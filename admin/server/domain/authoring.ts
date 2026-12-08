import { streamFinancialForms } from './stream-financial-forms'
import { inheritTransactionAttribution } from '@gcs-ssc-portal-portail/audit'
import { createHash } from 'node:crypto'
import { defineEventHandler, getQuery } from 'h3'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { validateDefinition } from '../../app/domain/forms'
import { designerSurveySchema, financialConfigurationReady } from '@gcs-ssc-portal-portail/forms'
import { requireAdminAccess, requireIntegrationAccess } from '../auth/access'
import { auditAdminAccess } from '../auth/accounts'
import { requireSameOrigin } from '../auth/request'
import { getAuthDb } from '../auth/runtime'
import { transaction, lock } from '../database/transaction'
import { readFundingCatalogue } from './manual-funding'
import { portalPublisher } from '../database/portal'
import { body, exact, fail, id, param, revision, sequence } from './http'
import { fundingGroup, fundingStream, latestFundingContexts, separateFundingContexts } from './funding-browse'
import { audience, selectOtherFormAudience } from './other-form-audience'
import { category, context, contextForPublication, formPin, link, otherForm, publication, subject } from './publication'
import type { Context, Publication } from './publication'
import type { PoolClient } from 'pg'

type ContextRow = { revision: number; context: Context }
type Link = z.infer<typeof link>
type Job = { sequence: number; request: unknown; payload: Publication; delivered_at: Date | null; terminal_error: string | null }

const manualContext = z.strictObject({ expectedRevision: sequence, context })
  .refine(({ context }) => context.kind !== 'opportunity' || context.nativeApplications === undefined,
    'Manual context cannot include native applications')
  .refine(({ context }) => context.kind !== 'agreement' || context.financialFields === undefined,
    'Manual financial questions must use saved form revisions')
const contextItems = z.array(z.strictObject({ id, context }))
const uniqueContexts = (items: z.infer<typeof contextItems>) => new Set(items.map(item => item.id)).size === items.length
const batchIdentity = { batchId: id, sourceRevision: revision }
const gcsContext = z.strictObject({
  ...batchIdentity, contexts: contextItems.max(100).refine(uniqueContexts),
})
const snapshotIdentity = { ...batchIdentity, pageCount: z.number().int().min(1).max(256) }
const snapshotRequest = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('page'), ...snapshotIdentity, pageIndex: z.number().int().min(0).max(255),
    contexts: contextItems.min(1).max(100).refine(uniqueContexts),
  }).refine(input => input.pageIndex < input.pageCount),
  z.strictObject({ kind: z.literal('finalize'), ...snapshotIdentity }),
])
const linkRequest = link.omit({ id: true, revision: true }).extend({ expectedRevision: sequence })
const formRequest = z.strictObject({ expectedRevision: sequence, definition: designerSurveySchema })
const publishRequest = z.strictObject({
  publicationId: id, linkId: id, linkRevision: revision, contextRevision: revision,
  bundles: z.array(z.strictObject({ subject: subject.extract(['agreement', 'application']), forms: z.array(formPin).min(1).max(12) })).max(2),
  financialWorkflows: z.array(z.strictObject({
    subject: subject.extract(['claim', 'forecast']), fiscalYearId: id,
    cadence: z.enum(['monthly', 'quarterly']),
    questions: z.array(formPin.extend({ beforeAmounts: z.boolean().optional() })).max(11),
  })).max(2).optional(),
}).refine(value => new Set(value.bundles.map(bundle => bundle.subject)).size === value.bundles.length,
  'Publish at most one bundle per subject')
  .refine(value => value.bundles.every(bundle => new Set(bundle.forms.map(form => form.formId)).size === bundle.forms.length),
    'Form IDs must be unique within each bundle')
  .refine(({ financialWorkflows = [] }) => new Set(financialWorkflows.map(item => item.subject)).size === financialWorkflows.length
    && financialWorkflows.every(item => (item.subject === 'forecast' || item.cadence === 'monthly')
      && new Set(item.questions.map(pin => pin.formId)).size === item.questions.length), 'Invalid financial workflow configuration')

async function latestContext(db: PoolClient, agencyId: string, connectionId: string | null, contextId: string) {
  const sourceId = connectionId ? `gcs:${connectionId}` : 'manual'
  const row = (await db.query<ContextRow>(
    'SELECT revision, context FROM business.contexts WHERE agency_id=$1 AND source_id=$2 AND context_id=$3 ORDER BY revision DESC LIMIT 1',
    [agencyId, sourceId, contextId],
  )).rows[0]
  if (!row) fail(404, 'Context not found')
  if (connectionId) {
    const batch = (await db.query<{ revision: number }>(
      'SELECT revision FROM business.context_batches WHERE agency_id=$1 AND connection_id=$2 ORDER BY revision DESC LIMIT 1',
      [agencyId, connectionId],
    )).rows[0]
    if (batch?.revision !== row.revision) fail(409, 'Context was retired by source')
  }
  return row
}

export async function latestLink(db: PoolClient, agencyId: string, linkId: string) {
  return (await db.query<Link>(
    `SELECT link_id AS id, revision, context_id AS "contextId", organization_id AS "organizationId",
        proponent_id AS "proponentId", connection_id AS "connectionId", active
     FROM business.links WHERE agency_id=$1 AND link_id=$2 ORDER BY revision DESC LIMIT 1`,
    [agencyId, linkId],
  )).rows[0]
}

async function queueSourceRefresh(
  db: PoolClient, agencyId: string, connectionId: string, input: z.infer<typeof gcsContext>,
) {
  const previous = await db.query<{ payload: unknown; request_kind: string | null }>(
    `SELECT DISTINCT ON (payload->'link'->>'organizationId', payload->'link'->>'contextId')
       payload, request->>'kind' AS request_kind
     FROM business.publications WHERE agency_id=$1
     ORDER BY payload->'link'->>'organizationId', payload->'link'->>'contextId', sequence DESC`,
    [agencyId],
  )
  const projected = new Map(input.contexts.map(item => [item.id, item.context]))
  for (const row of previous.rows) {
    if (row.request_kind === 'link-retirement') continue
    const current = publication.parse(row.payload)
    if (current.link.connectionId !== connectionId || current.contextRevision >= input.sourceRevision) continue
    const mapping = await latestLink(db, agencyId, current.link.id)
    if (!mapping?.active || mapping.revision !== current.link.revision
      || mapping.connectionId !== connectionId || mapping.organizationId !== current.link.organizationId
      || mapping.contextId !== current.link.contextId || mapping.proponentId !== current.link.proponentId) continue
    const source = projected.get(mapping.contextId)
    if (!source && !current.link.active) continue
    const active = source !== undefined
      && (source.proponentIds.includes(mapping.proponentId) || (source.kind === 'opportunity' && source.proponentIds.length === 0))
    const key = createHash('sha256').update(JSON.stringify([connectionId, mapping.id, input.batchId])).digest('hex')
    const publicationId = 'source-' + key
    const command = { kind: 'source-refresh', batchId: input.batchId, linkId: mapping.id, linkRevision: mapping.revision }
    const target = { ...mapping, active }
    const payload = publication.parse({
      ...current,
      publicationId,
      contextRevision: input.sourceRevision,
      context: contextForPublication(source ?? current.context, target),
      link: target,
    })
    await db.query(
      'INSERT INTO business.publications (agency_id,publication_id,request,payload) VALUES ($1,$2,$3,$4)',
      [agencyId, publicationId, JSON.stringify(command), JSON.stringify(payload)],
    )
  }
}

async function queueLinkRetirement(db: PoolClient, agencyId: string, prior: Link, next: number) {
  const head = (await db.query<{ payload: unknown }>(
    `SELECT payload FROM business.publications WHERE agency_id=$1
       AND payload->'link'->>'organizationId'=$2 AND payload->'link'->>'contextId'=$3
     ORDER BY sequence DESC LIMIT 1`,
    [agencyId, prior.organizationId, prior.contextId],
  )).rows[0]
  if (!head) return
  const current = publication.parse(head.payload)
  if (current.link.id !== prior.id) return
  const publicationId = 'retire-' + createHash('sha256').update(JSON.stringify([prior.id, next])).digest('hex')
  const request = { kind: 'link-retirement', linkId: prior.id, linkRevision: next }
  const target = { ...current.link, active: false, revision: next }
  const payload = publication.parse({ ...current, publicationId, link: target, context: contextForPublication(current.context, target) })
  await db.query(
    `INSERT INTO business.publications (agency_id,publication_id,request,payload,next_attempt_at)
     VALUES ($1,$2,$3,$4,now())`,
    [agencyId, publicationId, JSON.stringify(request), JSON.stringify(payload)],
  )
}

export const saveContext = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const contextId = param(event, 'contextId')
  const input = await body(event, manualContext)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const access = await requireAdminAccess(event, { action: 'write', agencyId }, db)
    if (access.agencySource !== 'manual') fail(403, 'Extension context is read-only')
    const { records } = await readFundingCatalogue(db, agencyId)
    const record = records.find(item => item.id === contextId)
    if (!record || record.kind !== input.context.kind || record.parentId !== input.context.streamId)
      fail(409, 'Context must match an agreement or opportunity and its stream in this agency')
    const stream = records.find(item => item.kind === 'stream' && item.id === record.parentId)
    const program = records.find(item => item.kind === 'program' && item.id === stream?.parentId)
    const nextContext = {
      ...input.context, title: record.title, streamTitle: stream?.title,
      ...(program ? { program: { id: program.id, title: program.title } } : {}),
    }
    const current = (await db.query<ContextRow>(
      "SELECT revision, context FROM business.contexts WHERE agency_id=$1 AND source_id='manual' AND context_id=$2 ORDER BY revision DESC LIMIT 1",
      [agencyId, contextId],
    )).rows[0]
    if ((current?.revision ?? 0) !== input.expectedRevision) fail(409, 'Context revision changed')
    if (current && current.context.kind !== input.context.kind) fail(409, 'Context kind cannot change')
    const next = input.expectedRevision + 1
    await db.query("INSERT INTO business.contexts VALUES ($1,'manual',$2,$3,$4)",
      [agencyId, next, contextId, JSON.stringify(nextContext)])
    return { contextId, revision: next, context: nextContext }
  })
})

export const pushContext = defineEventHandler(async event => {
  const { agencyId } = await requireIntegrationAccess(event, 'context:write')
  const input = await body(event, gcsContext)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const access = await requireIntegrationAccess(event, 'context:write', db)
    if (access.agencyId !== agencyId) fail(409, 'Connection scope changed')
    const { connectionId } = access
    return publishContextBatch(db, agencyId, connectionId, access.keyId, input)
  })
})

async function publishContextBatch(
  db: PoolClient, agencyId: string, connectionId: string, keyId: string, input: z.infer<typeof gcsContext>,
) {
  const old = (await db.query<{ payload: unknown }>(
    'SELECT payload FROM business.context_batches WHERE agency_id=$1 AND connection_id=$2 AND batch_id=$3',
    [agencyId, connectionId, input.batchId],
  )).rows[0]
  if (old) exact(old.payload, input)
  else {
    const latest = (await db.query<{ revision: number }>(
      'SELECT revision FROM business.context_batches WHERE agency_id=$1 AND connection_id=$2 ORDER BY revision DESC LIMIT 1',
      [agencyId, connectionId],
    )).rows[0]
    if (input.sourceRevision <= (latest?.revision ?? 0)) fail(409, 'Source revision is stale')
    await db.query('INSERT INTO business.context_batches VALUES ($1,$2,$3,$4,$5)',
      [agencyId, connectionId, input.batchId, input.sourceRevision, JSON.stringify(input)])
    const source = `gcs:${connectionId}`
    const encoded = JSON.stringify(input.contexts)
    const changedKind = await db.query(
      `SELECT 1 FROM jsonb_to_recordset($3::jsonb) AS incoming(id text, context jsonb)
       JOIN LATERAL (SELECT context FROM business.contexts
         WHERE agency_id=$1 AND source_id=$2 AND context_id=incoming.id ORDER BY revision DESC LIMIT 1) prior ON true
       WHERE prior.context->>'kind' <> incoming.context->>'kind' LIMIT 1`,
      [agencyId, source, encoded],
    )
    if (changedKind.rowCount) fail(409, 'Context kind cannot change')
    await db.query(
      `INSERT INTO business.contexts
       SELECT $1,$2,$3,incoming.id,incoming.context FROM jsonb_to_recordset($4::jsonb) AS incoming(id text, context jsonb)`,
      [agencyId, source, input.sourceRevision, encoded],
    )
    await db.query('DELETE FROM business.context_snapshot_pages WHERE agency_id=$1 AND connection_id=$2 AND revision<$3',
      [agencyId, connectionId, input.sourceRevision])
    await queueSourceRefresh(db, agencyId, connectionId, input)
    await auditAdminAccess(db, { actorId: keyId, action: 'context.sync', targetId: input.batchId, agencyId })
  }
  return { batchId: input.batchId, sourceRevision: input.sourceRevision }
}

export const pushContextSnapshot = defineEventHandler(async event => {
  const { agencyId } = await requireIntegrationAccess(event, 'context:write')
  const input = await body(event, snapshotRequest)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const access = await requireIntegrationAccess(event, 'context:write', db)
    if (access.agencyId !== agencyId) fail(409, 'Connection scope changed')
    const scope = [agencyId, access.connectionId]
    const identity = { batchId: input.batchId, sourceRevision: input.sourceRevision }
    const published = (await db.query<{ revision: number; batch_id: string }>(
      'SELECT revision, batch_id FROM business.context_batches WHERE agency_id=$1 AND connection_id=$2 ORDER BY revision DESC LIMIT 1',
      scope,
    )).rows[0]
    if (published && (published.revision > input.sourceRevision
      || (published.revision === input.sourceRevision && published.batch_id !== input.batchId))) fail(409, 'Source revision is stale')

    const staged = (await db.query<{ revision: number; batch_id: string; page_count: number }>(
      'SELECT revision, batch_id, page_count FROM business.context_snapshot_pages WHERE agency_id=$1 AND connection_id=$2 LIMIT 1',
      scope,
    )).rows[0]
    const sameBatch = staged?.revision === input.sourceRevision
    if (staged && (staged.revision > input.sourceRevision || (sameBatch
      && (staged.batch_id !== input.batchId || staged.page_count !== input.pageCount)))) fail(409, 'Snapshot identity changed')

    if (input.kind === 'page') {
      if (!sameBatch) {
        if (published?.revision === input.sourceRevision) fail(409, 'Published revision has no staged pages')
        await db.query('DELETE FROM business.context_snapshot_pages WHERE agency_id=$1 AND connection_id=$2', scope)
      }
      const previous = (await db.query<{ contexts: unknown }>(
        'SELECT contexts FROM business.context_snapshot_pages WHERE agency_id=$1 AND connection_id=$2 AND page_index=$3',
        [...scope, input.pageIndex],
      )).rows[0]
      if (previous) exact(previous.contexts, input.contexts)
      else {
        const encoded = JSON.stringify(input.contexts)
        const bytes = Buffer.byteLength(encoded)
        const { rows: [size] } = await db.query<{ bytes: number }>(
          'SELECT coalesce(sum(bytes),0)::integer AS bytes FROM business.context_snapshot_pages WHERE agency_id=$1 AND connection_id=$2', scope,
        )
        if ((size?.bytes ?? 0) + bytes > 64 * 1024 * 1024) fail(413, 'Staged snapshot exceeds limit')
        await db.query('INSERT INTO business.context_snapshot_pages VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [...scope, input.batchId, input.sourceRevision, input.pageIndex, input.pageCount, encoded, bytes])
      }
      return { ...identity, pageIndex: input.pageIndex }
    }

    if (!sameBatch) fail(409, 'Snapshot has no staged pages')
    const pages = (await db.query<{ contexts: z.infer<typeof contextItems> }>(
      'SELECT contexts FROM business.context_snapshot_pages WHERE agency_id=$1 AND connection_id=$2 ORDER BY page_index',
      scope,
    )).rows
    if (pages.length !== input.pageCount) fail(409, 'Snapshot pages are incomplete')
    const contexts = pages.flatMap(page => page.contexts)
    if (!uniqueContexts(contexts)) fail(409, 'Context IDs must be unique across snapshot pages')
    return publishContextBatch(db, agencyId, access.connectionId, access.keyId, { ...identity, contexts })
  })
})


export const saveLink = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const linkId = param(event, 'linkId')
  const input = await body(event, linkRequest)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const actor = await requireAdminAccess(event, { action: 'write', agencyId }, db)
    const prior = await latestLink(db, agencyId, linkId)
    if ((prior?.revision ?? 0) !== input.expectedRevision) fail(409, 'Link revision changed')
    if (prior && (prior.organizationId !== input.organizationId || prior.contextId !== input.contextId))
      fail(409, 'Link identity cannot change')
    const other = (await db.query(
      'SELECT 1 FROM business.links WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND link_id<>$4 LIMIT 1',
      [agencyId, input.organizationId, input.contextId, linkId],
    )).rows[0]
    if (other) fail(409, 'Organization and context already have a link')
    if (input.active) {
      const source = await latestContext(db, agencyId, input.connectionId, input.contextId)
      if ((source.context.kind === 'agreement' || source.context.proponentIds.length) && !source.context.proponentIds.includes(input.proponentId)) fail(409, 'Proponent is outside context')
      const candidate = await portalPublisher().query('SELECT 1 FROM business.organization_link_candidates WHERE id=$1',
        [input.organizationId])
      if (!candidate.rowCount) fail(404, 'Portal organization not found')
    } else if (!prior || prior.proponentId !== input.proponentId || prior.connectionId !== input.connectionId) {
      fail(409, 'Retirement must preserve the existing mapping')
    }
    if (prior && prior.active === input.active && prior.proponentId === input.proponentId
      && prior.connectionId === input.connectionId) return { linkId, revision: prior.revision }
    const next = input.expectedRevision + 1
    await db.query('INSERT INTO business.links VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [agencyId, linkId, next, input.contextId, input.organizationId, input.proponentId, input.connectionId, input.active])
    if (prior) await queueLinkRetirement(db, agencyId, prior, next)
    await auditAdminAccess(db, { actorId: actor.userId, action: input.active ? 'link.save' : 'link.retire', targetId: linkId, agencyId })
    if (prior?.active && prior.connectionId !== null) {
      await transaction(portalPublisher(), async portal => {
        await inheritTransactionAttribution(db, portal)
        await portal.query(
          `UPDATE business.submissions SET integration_badge=NULL
           WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND connection_id=$4
             AND link_id=$5 AND link_revision=$6 AND integration_badge IS NOT NULL`,
          [agencyId, prior.organizationId, prior.contextId, prior.connectionId, prior.id, prior.revision],
        )
      })
    }
    return { linkId, revision: next }
  })
})

export const saveForm = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const formId = param(event, 'formId')
  const input = await body(event, formRequest)
  const validated = validateDefinition(input.definition, null)
  if (validated.kind === 'invalid') fail(422, 'Form definition is invalid', {
    details: validated.issues.map(issue => ({ ...issue, path: issue.path.join('.') })),
  })
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    await requireAdminAccess(event, { action: 'write', agencyId }, db)
    const prior = (await db.query<{ revision: number }>(
      'SELECT revision FROM business.forms WHERE agency_id=$1 AND form_id=$2 ORDER BY revision DESC LIMIT 1', [agencyId, formId],
    )).rows[0]
    if ((prior?.revision ?? 0) !== input.expectedRevision) fail(409, 'Form revision changed')
    const next = input.expectedRevision + 1
    await db.query('INSERT INTO business.forms VALUES ($1,$2,$3,$4)',
      [agencyId, formId, next, JSON.stringify(validated.definition)])
    return { formId, revision: next }
  })
})

async function findJob(db: PoolClient, agencyId: string, publicationId: string) {
  return (await db.query<Job>(
    'SELECT sequence, request, payload, delivered_at, terminal_error FROM business.publications WHERE agency_id=$1 AND publication_id=$2',
    [agencyId, publicationId],
  )).rows[0]
}

async function deliver(db: PoolClient, job: Job, retry: boolean) {
  const { payload, sequence } = job
  if (job.terminal_error) return { publicationId: payload.publicationId, sequence, status: 'superseded' }
  let readback: { payload: unknown; sequence: number } | undefined
  try {
    readback = await transaction(portalPublisher(), async portal => {
      await inheritTransactionAttribution(db, portal)
      await lock(portal, 'publication', payload.agencyId, payload.link.organizationId, payload.link.contextId)
      const key = [payload.agencyId, payload.publicationId]
      const read = async () => (await portal.query<{ payload: unknown; sequence: number }>(
        'SELECT payload, sequence FROM business.publications WHERE agency_id=$1 AND id=$2', key,
      )).rows[0]
      const existing = await read()
      if (existing || !retry) return existing
      const currentLink = await latestLink(db, payload.agencyId, payload.link.id)
      if (currentLink?.revision !== payload.link.revision) fail(409, 'Publication link changed')
      if (payload.context.kind === 'opportunity' && payload.context.nativeApplications?.length) {
        const latest = await latestContext(db, payload.agencyId, payload.link.connectionId, payload.link.contextId)
        if (latest.revision !== payload.contextRevision) fail(409, 'Shared applications were superseded')
      }
      const head = (await portal.query<{ sequence: number }>(
        'SELECT sequence FROM business.publications WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 ORDER BY sequence DESC LIMIT 1',
        [payload.agencyId, payload.link.organizationId, payload.link.contextId],
      )).rows[0]
      if (head && head.sequence > sequence) fail(409, 'Publication superseded')
      await portal.query('INSERT INTO business.publications VALUES ($1,$2,$3,$4,$5,$6)',
        [...key, sequence, payload.link.organizationId, payload.link.contextId, JSON.stringify(payload)])
      return read()
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 409) throw error
    fail(503, 'Portal readback unavailable', { code: 'PUBLICATION_READBACK_UNAVAILABLE' })
  }
  if (readback) {
    exact(readback, { payload, sequence })
    await db.query('UPDATE business.publications SET delivered_at=COALESCE(delivered_at, now()) WHERE agency_id=$1 AND publication_id=$2',
      [payload.agencyId, payload.publicationId])
  }
  return { publicationId: payload.publicationId, sequence, status: readback ? 'published' : 'pending' }
}

export async function retryPendingPublications() {
  const pool = getAuthDb()
  const due = `delivered_at IS NULL AND terminal_error IS NULL AND next_attempt_at <= now()`
  const pending = await pool.query<{ agency_id: string, publication_id: string }>(
    `SELECT agency_id, publication_id FROM business.publications WHERE ${due}
     ORDER BY next_attempt_at, sequence LIMIT 20`,
  )
  for (const item of pending.rows) {
    await transaction(pool, async db => {
      await lock(db, 'agency', item.agency_id)
      const result = await db.query<Job>(
        `SELECT * FROM business.publications WHERE agency_id=$1 AND publication_id=$2 AND ${due}`,
        [item.agency_id, item.publication_id],
      )
      const job = result.rows[0]
      if (!job) return
      try {
        await deliver(db, job, true)
      } catch (error) {
        const terminal = typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 409
        await db.query(
          `UPDATE business.publications SET terminal_error=$3, next_attempt_at=now() + interval '30 seconds'
           WHERE agency_id=$1 AND publication_id=$2`,
          [item.agency_id, item.publication_id, terminal ? 'context-superseded-or-link-changed' : null],
        )
      }
    })
  }
}

async function publicationHead(db: PoolClient, agencyId: string, mapping: Link) {
  const row = (await db.query<{ payload: unknown }>(
    `SELECT payload FROM business.publications
     WHERE agency_id=$1 AND payload->'link'->>'id'=$2 AND terminal_error IS NULL
     ORDER BY sequence DESC LIMIT 1`, [agencyId, mapping.id],
  )).rows[0]
  const head = row && publication.parse(row.payload)
  return head?.link.active && head.link.revision === mapping.revision ? head : undefined
}

const distribution = z.strictObject({
  commandId: id, form: formPin, maxRuns: otherForm.shape.maxRuns, categoryId: id.optional(), audience,
})

export async function distributeOtherForm(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const input = await body(event, distribution)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const actor = await requireAdminAccess(event, { action: 'write', agencyId }, db)
    const replay = (await db.query<{ request: unknown }>(
      "SELECT request FROM business.publications WHERE agency_id=$1 AND request->>'commandId'=$2",
      [agencyId, input.commandId],
    )).rows
    if (replay.length) {
      exact(replay[0]?.request, input)
      return { queued: replay.length }
    }
    const definition = designerSurveySchema.parse((await db.query<{ definition: unknown }>(
      'SELECT definition FROM business.forms WHERE agency_id=$1 AND form_id=$2 AND revision=$3',
      [agencyId, input.form.formId, input.form.revision],
    )).rows[0]?.definition ?? fail(404, 'Form revision not found'))
    if (definition.questions.some(question => question.type === 'claim' || question.type === 'forecast'))
      fail(422, 'Financial fields require a financial subject')
    const selectedCategory = input.categoryId ? category.parse((await db.query(
      'SELECT id,title FROM business.other_form_categories WHERE agency_id=$1 AND id=$2', [agencyId, input.categoryId],
    )).rows[0] ?? fail(404, 'Category not found')) : undefined
    const { rows } = await db.query<ContextRow & { mapping: Link }>(
      `WITH contexts AS (${latestFundingContexts}), links AS (
        SELECT DISTINCT ON (link_id) link_id AS id, revision, context_id AS "contextId",
          connection_id AS "connectionId", organization_id AS "organizationId", proponent_id AS "proponentId", active
        FROM business.links WHERE agency_id=$1 ORDER BY link_id, revision DESC
      )
      SELECT contexts.context, contexts.revision, to_jsonb(links) AS mapping FROM contexts JOIN links
        ON links."contextId"=contexts."contextId" AND links."connectionId" IS NOT DISTINCT FROM contexts."connectionId"
      WHERE active AND context->>'kind'='agreement' AND (context->'proponentIds') ? links."proponentId"
      ORDER BY links.id`, [agencyId],
    )
    const { records } = await readFundingCatalogue(db, agencyId)
    const targets = selectOtherFormAudience(rows.flatMap(({ context, revision, mapping }) => {
      if (context.kind !== 'agreement') return []
      const stream = mapping.connectionId === null && records.find(item => item.kind === 'stream' && item.id === context.streamId)
      return [{ ...mapping, mapping, context, revision, number: context.agreementNumber ?? mapping.contextId,
        programId: context.program?.id ?? (stream ? stream.parentId ?? undefined : undefined), streamId: context.streamId }]
    }), input.audience)
    if (!targets?.length) fail(422, 'Audience has no linked agreements or agreement numbers are unknown or ambiguous')
    for (const target of targets) {
      const { mapping } = target
      const head = await publicationHead(db, agencyId, mapping)
      const bundles = head?.bundles ?? []
      const forms = bundles.find(bundle => bundle.subject === 'agreement')?.forms ?? []
      const publicationId = 'other-' + createHash('sha256').update(JSON.stringify([input.commandId, mapping.id])).digest('hex')
      const payload = publication.parse({
        formatVersion: 1, agencyId, publicationId, contextRevision: target.revision, link: mapping, context: target.context,
        bundles: [...bundles.filter(bundle => bundle.subject !== 'agreement'), {
          subject: 'agreement', forms: [...forms.filter(form => form.formId !== input.form.formId),
            { ...input.form, definition, otherForm: { maxRuns: input.maxRuns, category: selectedCategory } }],
        }],
      })
      await db.query(
        'INSERT INTO business.publications (agency_id,publication_id,request,payload,next_attempt_at) VALUES ($1,$2,$3,$4,now())',
        [agencyId, publicationId, JSON.stringify(input), JSON.stringify(payload)],
      )
    }
    await auditAdminAccess(db, { actorId: actor.userId, action: 'publication.record', targetId: input.commandId, agencyId })
    return { queued: targets.length }
  })
}

export const createPublication = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const input = await body(event, publishRequest)
  const job = await transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const actor = await requireAdminAccess(event, { action: 'write', agencyId }, db)
    const prior = await findJob(db, agencyId, input.publicationId)
    if (prior) {
      exact(prior.request, input)
      return prior
    }
    const mapping = await latestLink(db, agencyId, input.linkId)
    if (!mapping || mapping.revision !== input.linkRevision) fail(409, 'Link revision changed')
    const source = mapping.active ? await latestContext(db, agencyId, mapping.connectionId, mapping.contextId)
      : (await db.query<ContextRow>(
          'SELECT revision, context FROM business.contexts WHERE agency_id=$1 AND source_id=$2 AND context_id=$3 AND revision=$4',
          [agencyId, mapping.connectionId ? `gcs:${mapping.connectionId}` : 'manual', mapping.contextId, input.contextRevision],
        )).rows[0]
    if (!source || source.revision !== input.contextRevision) fail(409, 'Context revision changed')
    if (mapping.active && (source.context.kind === 'agreement' || source.context.proponentIds.length)
      && !source.context.proponentIds.includes(mapping.proponentId)) fail(409, 'Proponent is outside context')
    const workflows = input.financialWorkflows ?? []
    if ((!mapping.active && (input.bundles.length || workflows.length))
      || input.bundles.some(bundle => (bundle.subject === 'application') !== (source.context.kind === 'opportunity'))
      || (workflows.length && source.context.kind !== 'agreement')
      || (mapping.active && source.context.kind === 'agreement' && !input.bundles.length && !workflows.length))
      fail(400, 'Publication must match the active context')
    async function questionnaire(pin: z.infer<typeof formPin>) {
      const form = (await db.query<{ definition: unknown }>(
        'SELECT definition FROM business.forms WHERE agency_id=$1 AND form_id=$2 AND revision=$3', [agencyId, pin.formId, pin.revision],
      )).rows[0]
      if (!form) fail(404, 'Form revision not found')
      const definition = designerSurveySchema.parse(form.definition)
      if (definition.questions.some(question => question.type === 'claim' || question.type === 'forecast'))
        fail(422, 'Financial fields are provided by the agreement workflow')
      return { ...pin, definition }
    }
    const bundles: Publication['bundles'] = await Promise.all(input.bundles.map(async bundle => ({
      subject: bundle.subject, forms: await Promise.all(bundle.forms.map(questionnaire)),
    })))
    const agreementContext = source.context
    if (agreementContext.kind === 'agreement') {
      for (const workflow of workflows) {
        const year = agreementContext.financial.find(item => item.fiscalYearId === workflow.fiscalYearId)
        const config = year && { ...year.balance, cadence: workflow.cadence }
        if (!config || !financialConfigurationReady({ type: workflow.subject, config, required: true }))
          fail(422, 'The selected fiscal year needs an agreement budget')
        const claim = workflow.subject === 'claim'
        const title = claim ? { en: 'Claim expenses', fr: 'Dépenses de la demande' }
          : { en: 'Forecast amounts', fr: 'Montants prévus' }
        const questionId = claim ? 'expenses' : 'amounts'
        const formId = 'agreement-' + workflow.subject
        if (workflow.questions.some(pin => pin.formId === formId)) fail(422, 'Reserved financial entry identifier')
        const progress = { en: 'Progress', fr: 'Progrès' }
        const supportingDocuments = { en: 'Supporting documents', fr: 'Documents justificatifs' }
        const definition = designerSurveySchema.parse({
          schemaVersion: 6, title, attachments: { enabled: true },
          questions: [
            { id: questionId, type: workflow.subject, label: title, config, required: true },
            ...(claim ? [
              { id: 'progress-description', type: 'textarea', required: false,
                label: { en: 'Describe progress this period', fr: 'Décrivez les progrès réalisés pendant cette période' } },
            ] : []),
            { id: 'supporting-documents', type: 'upload', label: supportingDocuments, required: false },
          ],
          pages: [
            { id: workflow.subject, title, questionIds: [questionId, 'supporting-documents'], groups: [], branches: [] },
            ...(claim ? [{ id: 'progress', title: progress, questionIds: ['progress-description'], groups: [], branches: [] }] : []),
          ],
        })
        const streamForms = (() => {
          try {
            return streamFinancialForms(
              (agreementContext.financialFields ?? []).filter(field => field.target === workflow.subject),
              source.revision, config.currency,
            )
          } catch (error) {
            if (error instanceof z.ZodError) fail(422, 'The Stream fields cannot be published with the current form controls')
            throw error
          }
        })()
        const extraForms = await Promise.all(workflow.questions.map(async ({ beforeAmounts, ...pin }) => ({
          beforeAmounts, form: await questionnaire(pin),
        })))
        const forms = [
          ...streamForms.filter(entry => entry.beforeAmounts).map(entry => entry.form),
          ...extraForms.filter(entry => entry.beforeAmounts).map(entry => entry.form),
          { formId, revision: source.revision, definition },
          ...streamForms.filter(entry => !entry.beforeAmounts).map(entry => entry.form),
          ...extraForms.filter(entry => !entry.beforeAmounts).map(entry => entry.form),
        ]
        if (forms.length > 100 || new Set(forms.map(form => form.formId)).size !== forms.length)
          fail(422, 'Financial forms must have unique identifiers and fit the submission limit')
        bundles.push({ subject: workflow.subject, forms })
      }
    }
    if (mapping.active && source.context.kind === 'agreement') {
      const head = await publicationHead(db, agencyId, mapping)
      const distributed = head?.bundles.find(bundle => bundle.subject === 'agreement')?.forms.filter(form => form.otherForm) ?? []
      const agreement = bundles.find(bundle => bundle.subject === 'agreement')
      const retained = distributed.filter(form => !agreement?.forms.some(pin => pin.formId === form.formId))
      if (agreement) {
        agreement.forms = [...agreement.forms.map(form => {
          const prior = distributed.find(item => item.formId === form.formId)
          return prior ? { ...form, otherForm: prior.otherForm } : form
        }), ...retained]
      } else if (retained.length) bundles.push({ subject: 'agreement', forms: retained })
    }
    const payload = publication.parse({
      formatVersion: 1, agencyId, publicationId: input.publicationId, contextRevision: input.contextRevision,
      link: mapping, context: contextForPublication(source.context, mapping), bundles,
    })
    const inserted = (await db.query<Job>(
      'INSERT INTO business.publications (agency_id,publication_id,request,payload) VALUES ($1,$2,$3,$4) RETURNING *',
      [agencyId, input.publicationId, JSON.stringify(input), JSON.stringify(payload)],
    )).rows[0]
    if (!inserted) fail(500, 'Publication job was not recorded')
    await auditAdminAccess(db, { actorId: actor.userId, action: 'publication.record', targetId: input.publicationId, agencyId })
    return inserted
  })
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    await requireAdminAccess(event, { action: 'write', agencyId }, db)
    return deliver(db, job, true)
  })
})

export const readPublication = defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  const publicationId = param(event, 'publicationId')
  const retry = event.method === 'POST'
  if (retry) requireSameOrigin(event)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    await requireAdminAccess(event, { action: retry ? 'write' : 'read', agencyId }, db)
    const job = await findJob(db, agencyId, publicationId)
    if (!job) fail(404, 'Publication not found')
    return deliver(db, job, retry)
  })
})

const agencyBrowse = z.object({
  q: z.string().trim().max(120).default(''),
  kind: z.enum(['agreement', 'opportunity']).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  context: id.optional(),
  source: id.optional(),
  group: fundingGroup.optional(),
  stream: fundingStream.optional(),
  browse: z.literal('none').optional(),
})

export const readAgency = defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  const parsed = agencyBrowse.safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Invalid catalogue filters')
  const { q, kind, page, context: selectedId, source, group, stream, browse } = parsed.data
  const db = getAuthDb()
  const [contexts, forms, links, publications] = await Promise.all([
    db.query<ContextRow & { contextId: string; connectionId: string | null; selected: boolean }>(
      `WITH latest AS (${latestFundingContexts}), catalogue AS (${separateFundingContexts}), matches AS (
        SELECT * FROM (
          SELECT * FROM catalogue WHERE $7::text IS NOT NULL
          UNION ALL
          SELECT latest.*, NULL::text AS "programGroup" FROM latest WHERE $7::text IS NULL
        ) available
        WHERE $9::text IS DISTINCT FROM 'none'
          AND ($7::text IS NULL OR "programGroup"=$7)
          AND ($8::text IS NULL OR context->>'streamId'=$8)
          AND ($2 = '' OR strpos(lower(concat_ws(' ', context->'title'->>'en', context->'title'->>'fr',
          "contextId", context->>'streamId')), lower($2)) > 0)
          AND ($3::text IS NULL OR context->>'kind' = $3)
        ORDER BY lower(context->'title'->>'en'), "contextId", "connectionId" NULLS FIRST
        LIMIT 26 OFFSET $4
      )
      SELECT *, lower(context->'title'->>'en') AS sort_title, false AS selected FROM matches
      UNION ALL
      SELECT latest.*, NULL::text AS "programGroup", lower(context->'title'->>'en') AS sort_title, true AS selected FROM latest WHERE "contextId" = $5
        AND "connectionId" IS NOT DISTINCT FROM $6::text
      ORDER BY selected, sort_title, "contextId", "connectionId" NULLS FIRST`,
      [agencyId, q, kind ?? null, (page - 1) * 25, selectedId ?? null, source ?? null, group ?? null, stream ?? null, browse ?? null],
    ),
    db.query(`SELECT DISTINCT ON (form_id) form_id AS "formId",revision,definition
      FROM business.forms WHERE agency_id=$1 ORDER BY form_id,revision DESC`, [agencyId]),
    db.query<{ organizationId: string }>(`SELECT * FROM (
        SELECT DISTINCT ON (link_id) link_id AS id,revision,context_id AS "contextId",
          organization_id AS "organizationId",proponent_id AS "proponentId",connection_id AS "connectionId",active
        FROM business.links WHERE agency_id=$1 AND context_id=$2 ORDER BY link_id,revision DESC
      ) latest WHERE "connectionId" IS NOT DISTINCT FROM $3::text`, [agencyId, selectedId ?? null, source ?? null]),
    db.query(`SELECT publication_id AS "publicationId",sequence,payload,delivered_at AS "deliveredAt",terminal_error AS "terminalError"
      FROM business.publications WHERE agency_id=$1 AND payload->'link'->>'contextId'=$2
        AND payload->'link'->>'connectionId' IS NOT DISTINCT FROM $3
      ORDER BY sequence DESC LIMIT 100`, [agencyId, selectedId ?? null, source ?? null]),
  ])
  const organizationIds = [...new Set(links.rows.map(item => item.organizationId))]
  const organizations = organizationIds.length ? (await portalPublisher().query(
    'SELECT id,name FROM business.organization_link_candidates WHERE id = ANY($1::text[])', [organizationIds],
  )).rows : []
  const matches = contexts.rows.filter(row => !row.selected)
  return { contexts: matches.slice(0, 25), hasMoreContexts: matches.length > 25,
    selectedContext: contexts.rows.find(row => row.selected) ?? null, forms: forms.rows, links: links.rows,
    publications: publications.rows, organizations }
})

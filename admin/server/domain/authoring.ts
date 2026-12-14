import { isDeepStrictEqual } from 'node:util'
import { createHash } from 'node:crypto'
import { defineEventHandler, getQuery } from 'h3'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { designerSurveySchema, financialConfigurationReady, validateDefinition } from '@gcs-ssc-portal-portail/forms'
import { auditAdminAccess } from '../auth/accounts'
import { requireSameOrigin } from '../auth/request'
import { lock } from '../database/transaction'
import { readAgencyFiscalYears } from './agency-fiscal-years'
import { readFundingCatalogue } from './manual-funding'
import { agencyTransaction, portalPublicationReader, portalPublisher } from '../database/portal'
import { body, exact, fail, id, param, revision, sequence } from './http'
import { fundingContextPage, latestFundingContexts } from './funding-browse'
import { audience, selectOtherFormAudience } from './other-form-audience'
import { category, context, formPin, link, otherForm, publication, subject } from './publication'
import type { Context, Publication } from './publication'
import type { PoolClient } from 'pg'

type ContextRow = { revision: number; context: Context }
type Link = z.infer<typeof link>
const manualContext = z.strictObject({ expectedRevision: sequence, context })
  .refine(({ context }) => context.kind === 'agreement', 'Configure opportunities in the agency catalogue')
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

async function fundingContext(db: PoolClient, agencyId: string, contextId: string, requestedRevision?: number) {
  const row = (await db.query<ContextRow>(
    `SELECT revision, context FROM (
      SELECT revision, context FROM business.resolved_contexts WHERE agency_id=$1 AND context_id=$2
      UNION ALL
      SELECT revision, context FROM business.resolved_opportunities WHERE agency_id=$1 AND id=$2
    ) candidates
    WHERE $3::integer IS NULL OR revision=$3
    ORDER BY revision DESC LIMIT 1`,
    [agencyId, contextId, requestedRevision ?? null],
  )).rows[0]
  if (!row?.context.opensAt || !row.context.closesAt) return
  return { revision: row.revision, context: context.parse(row.context) }
}

async function latestLink(db: PoolClient, agencyId: string, linkId: string) {
  return (await db.query<Link>(
    `SELECT link_id AS id, revision, context_id AS "contextId", organization_id AS "organizationId",
        proponent_id AS "proponentId", active
     FROM business.links WHERE agency_id=$1 AND link_id=$2 ORDER BY revision DESC LIMIT 1`,
    [agencyId, linkId],
  )).rows[0]
}

async function insertPublication(db: PoolClient, input: { record: Publication; request: unknown; retired?: boolean }) {
  const { record, request, retired } = input
  const { agencyId, publicationId, contextRevision, link: mapping, bundles } = record
  await lock(db, 'publication', agencyId, mapping.organizationId, mapping.contextId)
  const payload = {
    formatVersion: record.formatVersion, agencyId, publicationId, contextRevision, contextKind: record.context.kind,
    link: { id: mapping.id, revision: mapping.revision }, retired,
    bundles: bundles.map(bundle => ({
      subject: bundle.subject,
      forms: bundle.forms.map(({ formId, revision, definition, otherForm }) => {
        const generated = (bundle.subject === 'claim' || bundle.subject === 'forecast') && formId === 'agreement-' + bundle.subject
        return { formId, revision, otherForm, definition: generated ? definition : undefined }
      }),
    })),
  }
  try {
    const row = (await db.query<{ sequence: number }>(
      `INSERT INTO business.publications (agency_id,id,organization_id,context_id,request,payload)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING sequence`,
      [agencyId, publicationId, mapping.organizationId, mapping.contextId, JSON.stringify(request), JSON.stringify(payload)],
    )).rows[0]
    if (!row) fail(500, 'Publication was not recorded')
    return { publicationId, sequence: row.sequence, status: 'published' }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '42501') fail(503, 'Publication unavailable')
    throw error
  }
}

async function retirePublication(db: PoolClient, agencyId: string, prior: Link, next: number) {
  const current = await publicationHead(db, agencyId, prior)
  if (!current) return
  const publicationId = 'retire-' + createHash('sha256').update(JSON.stringify([prior.id, next])).digest('hex')
  await insertPublication(db, {
    record: { ...current, publicationId }, retired: true,
    request: { kind: 'link-retirement', linkId: prior.id, linkRevision: next },
  })
}

export const saveContext = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const contextId = param(event, 'contextId')
  const input = await body(event, manualContext)
  return agencyTransaction(event, agencyId, async (db, admin) => {
    const { records } = await readFundingCatalogue(admin, agencyId, db)
    const record = records.find(item => item.id === contextId)
    if (!record || input.context.kind !== 'agreement' || record.kind !== 'agreement' || record.parentId !== input.context.streamId)
      fail(409, 'Context must match an agreement and its stream in this agency')
    const stream = records.find(item => item.kind === 'stream' && item.id === record.parentId)
    const program = records.find(item => item.kind === 'program' && item.id === stream?.parentId)
    const nextContext = {
      ...input.context, title: record.title, streamTitle: stream?.title,
      ...(program ? { program: { id: program.id, title: program.title } } : {}),
    }
    const current = (await db.query<ContextRow>(
      "SELECT revision, context FROM business.resolved_contexts WHERE agency_id=$1 AND context_id=$2 ORDER BY revision DESC LIMIT 1",
      [agencyId, contextId],
    )).rows[0]
    if ((current?.revision ?? 0) !== input.expectedRevision) fail(409, 'Context revision changed')
    if (current && current.context.kind !== input.context.kind) fail(409, 'Context kind cannot change')
    const prior = current?.context.kind === 'agreement' ? current.context.financial : []
    const changed = input.context.financial.filter(entry => !prior.some(item => isDeepStrictEqual(item, entry)))
    if (changed.length) {
      const years = await readAgencyFiscalYears(admin, agencyId)
      for (const entry of changed) {
        const budget = records.find(item => item.kind === 'budget' && item.parentId === contextId && item.id === entry.fiscalYearId)
        const year = years.find(item => item.year === budget?.fiscalYear)
        if (!year || year.periodStart !== entry.balance.periodStart) fail(400, 'Financial periods must match the agreement budget’s agency fiscal year')
      }
    }
    const next = input.expectedRevision + 1
    await db.query("INSERT INTO business.contexts (agency_id, revision, context_id, context) VALUES ($1,$2,$3,business.pin_agreement($1,$3,$4::jsonb))",
      [agencyId, next, contextId, JSON.stringify(nextContext)])
    return { contextId, revision: next, context: nextContext }
  })
})

export const saveLink = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const linkId = param(event, 'linkId')
  const input = await body(event, linkRequest)
  return agencyTransaction(event, agencyId, async (db, admin, actor) => {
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
      const source = await fundingContext(db, agencyId, input.contextId)
      if (!source) fail(404, 'Context not found')
      if ((source.context.kind === 'agreement' || source.context.proponentIds.length) && !source.context.proponentIds.includes(input.proponentId)) fail(409, 'Proponent is outside context')
      const candidate = await db.query('SELECT 1 FROM business.organization_link_candidates WHERE id=$1',
        [input.organizationId])
      if (!candidate.rowCount) fail(404, 'Portal organization not found')
    } else if (!prior || prior.proponentId !== input.proponentId) {
      fail(409, 'Retirement must preserve the existing mapping')
    }
    if (prior && prior.active === input.active && prior.proponentId === input.proponentId) return { linkId, revision: prior.revision }
    const next = input.expectedRevision + 1
    await db.query('INSERT INTO business.links VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [agencyId, linkId, next, input.contextId, input.organizationId, input.proponentId, input.active])
    if (prior) await retirePublication(db, agencyId, prior, next)
    await auditAdminAccess(admin, { actorId: actor.userId, action: input.active ? 'link.save' : 'link.retire', targetId: linkId, agencyId })
    return { linkId, revision: next }
  })
})

export const saveForm = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const formId = param(event, 'formId')
  const input = await body(event, formRequest)
  const validated = validateDefinition(input.definition)
  if (validated.kind === 'invalid') fail(422, 'Form definition is invalid', {
    details: validated.issues.map(issue => ({ ...issue, path: issue.path.join('.') })),
  })
  return agencyTransaction(event, agencyId, async db => {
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

async function publicationHead(db: PoolClient, agencyId: string, mapping: Link) {
  const row = (await db.query<{ payload: unknown }>(
    `SELECT payload FROM business.resolved_publications
     WHERE agency_id=$1 AND payload->'link'->>'id'=$2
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
  return agencyTransaction(event, agencyId, async (db, admin, actor) => {
    const replay = (await db.query<{ request: unknown }>(
      "SELECT request FROM business.publications WHERE agency_id=$1 AND request->>'commandId'=$2",
      [agencyId, input.commandId],
    )).rows
    if (replay.length) {
      exact(replay[0]?.request, input)
      return { published: replay.length }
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
          organization_id AS "organizationId", proponent_id AS "proponentId", active
        FROM business.links WHERE agency_id=$1 ORDER BY link_id, revision DESC
      )
      SELECT contexts.context, contexts.revision, to_jsonb(links) AS mapping FROM contexts JOIN links
        ON links."contextId"=contexts."contextId"
      WHERE active AND context->>'kind'='agreement' AND (context->'proponentIds') ? links."proponentId"
      ORDER BY links.id`, [agencyId],
    )
    const { records } = await readFundingCatalogue(admin, agencyId, db)
    const targets = selectOtherFormAudience(rows.flatMap(({ context, revision, mapping }) => {
      if (context.kind !== 'agreement') return []
      const stream = records.find(item => item.kind === 'stream' && item.id === context.streamId)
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
      await insertPublication(db, { record: payload, request: input })
    }
    await auditAdminAccess(admin, { actorId: actor.userId, action: 'publication.distribute', targetId: input.commandId, agencyId })
    return { published: targets.length }
  })
}

export const createPublication = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const input = await body(event, publishRequest)
  return agencyTransaction(event, agencyId, async (db, admin, actor) => {
    const prior = (await db.query<{ request: unknown; sequence: number }>(
      'SELECT request, sequence FROM business.publications WHERE agency_id=$1 AND id=$2', [agencyId, input.publicationId],
    )).rows[0]
    if (prior) {
      exact(prior.request, input)
      return { publicationId: input.publicationId, sequence: prior.sequence, status: 'published' }
    }
    const mapping = await latestLink(db, agencyId, input.linkId)
    if (!mapping || mapping.revision !== input.linkRevision) fail(409, 'Link revision changed')
    const source = await fundingContext(db, agencyId, mapping.contextId, mapping.active ? undefined : input.contextRevision)
    if (!source || source.revision !== input.contextRevision) fail(409, 'Context revision changed')
    if (mapping.active && (source.context.kind === 'agreement' || source.context.proponentIds.length)
      && !source.context.proponentIds.includes(mapping.proponentId)) fail(409, 'Proponent is outside context')
    const workflows = input.financialWorkflows ?? []
    if ((!mapping.active && (input.bundles.length || workflows.length))
      || input.bundles.some(bundle => (bundle.subject === 'application') !== (source.context.kind === 'opportunity'))
      || (workflows.length && source.context.kind !== 'agreement')
      || (mapping.active && !input.bundles.length && !workflows.length))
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
        const extraForms = await Promise.all(workflow.questions.map(async ({ beforeAmounts, ...pin }) => ({
          beforeAmounts, form: await questionnaire(pin),
        })))
        const forms = [
          ...extraForms.filter(entry => entry.beforeAmounts).map(entry => entry.form),
          { formId, revision: source.revision, definition },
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
    const record = publication.parse({
      formatVersion: 1, agencyId, publicationId: input.publicationId, contextRevision: input.contextRevision,
      link: mapping, context: source.context, bundles,
    })
    const result = await insertPublication(db, { record, request: input })
    await auditAdminAccess(admin, { actorId: actor.userId, action: 'publication.record', targetId: input.publicationId, agencyId })
    return result
  })
})

export const readPublication = defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  const publicationId = param(event, 'publicationId')
  const row = (await portalPublisher().query<{ sequence: number }>(
    'SELECT sequence FROM business.publications WHERE agency_id=$1 AND id=$2', [agencyId, publicationId],
  )).rows[0]
  if (!row) fail(404, 'Publication not found')
  return { publicationId, sequence: row.sequence, status: 'published' }
})

const agencyBrowse = z.strictObject({
  q: z.string().trim().max(120).default(''),
  kind: z.enum(['agreement', 'opportunity']).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  context: id.optional(),
  browse: z.literal('none').optional(),
})

export const readAgency = defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  const parsed = agencyBrowse.safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Invalid catalogue filters')
  const { q, kind, page, context: selectedId, browse } = parsed.data
  const db = portalPublisher()
  const [contexts, forms, links, publications] = await Promise.all([
    fundingContextPage(portalPublicationReader(), { agencyId, q, kind, page, selectedId, browse }),
    db.query(`SELECT DISTINCT ON (form_id) form_id AS "formId",revision,definition
      FROM business.forms WHERE agency_id=$1 ORDER BY form_id,revision DESC`, [agencyId]),
    db.query<{ organizationId: string }>(`SELECT DISTINCT ON (link_id) link_id AS id,revision,context_id AS "contextId",
          organization_id AS "organizationId",proponent_id AS "proponentId",active
        FROM business.links WHERE agency_id=$1 AND context_id=$2 ORDER BY link_id,revision DESC`, [agencyId, selectedId ?? null]),
    db.query(`SELECT id AS "publicationId",sequence,payload,published_at AS "publishedAt"
      FROM business.resolved_publications WHERE agency_id=$1 AND context_id=$2
      ORDER BY sequence DESC LIMIT 100`, [agencyId, selectedId ?? null]),
  ])
  const organizationIds = [...new Set(links.rows.map(item => item.organizationId))]
  const organizations = organizationIds.length ? (await db.query(
    'SELECT id,name FROM business.organization_link_candidates WHERE id = ANY($1::text[])', [organizationIds],
  )).rows : []
  return { ...contexts, forms: forms.rows, links: links.rows, publications: publications.rows, organizations }
})

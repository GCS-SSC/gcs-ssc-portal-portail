import { submissionStatus } from '../../app/domain/submission-status'
import { inheritTransactionAttribution } from '@gcs-ssc-portal-portail/audit'
import { defineEventHandler, getQuery } from 'h3'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { requireIntegrationAccess } from '../auth/access'
import { auditAdminAccess } from '../auth/accounts'
import { getAuthDb } from '../auth/runtime'
import { portalPublisher } from '../database/portal'
import { lock, transaction } from '../database/transaction'
import { body, cursor, exact, fail, id, param, parse, revision, sequence } from './http'
import { latestLink } from './authoring'

type IntegrationScope = { agencyId: string; connectionId: string }
type Submission = {
  id: string; link_id: string; link_revision: number; revision: number; sequence: number;
  native_id: string | null; native_submission_id: string | null;
}
type Export = {
  sequence: string; submissionId: string; revision: number; kind: string; payload: unknown; createdAt: Date;
  linkId: string; linkRevision: number; submissionActive: boolean;
}

const exportSelect = `SELECT e.sequence, e.submission_id AS "submissionId", e.revision, e.kind, e.payload,
   e.created_at AS "createdAt", s.link_id AS "linkId", s.link_revision AS "linkRevision",
   s.submission_state='submitted' AS "submissionActive"
   FROM business.exports e JOIN business.submissions s ON s.id=e.submission_id
   WHERE e.agency_id=$1 AND e.connection_id=$2`
const pageQuery = z.strictObject({ after: cursor.default('0'), limit: z.coerce.number().int().min(1).max(100).default(50) })
const detailQuery = z.strictObject({ sequence: cursor })
const nativeId = z.string().regex(/^[1-9][0-9]{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n)
const reason = z.string().trim().min(1).max(255)
const outcome = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('staged'), reason }),
  z.strictObject({ status: z.literal('blocked'), reason }),
  z.strictObject({ status: z.literal('imported'), kind: z.enum(['claim', 'forecast']), nativeId }),
])
const stageOrder = { staged: 0, blocked: 1, imported: 2 }
const receipt = z.strictObject({ sequence: cursor, revision, linkId: id, linkRevision: revision, itemId: id, outcome })
const exportedItems = z.object({ items: z.array(z.object({ itemId: id, delivery: z.object({ kind: z.string() }) })) })
const fence = { revision, sequence, linkId: id, linkRevision: revision, nativeId, nativeSubmissionId: nativeId, commandId: id }
const followUp = z.discriminatedUnion('action', [
  z.strictObject({ ...fence, action: z.literal('record-linked') }),
  z.strictObject({ ...fence, action: z.literal('status-changed'), status: submissionStatus }),
  z.strictObject({ ...fence, action: z.literal('return-offered'), returnId: id, nativeRevision: revision, message: reason }),
  z.strictObject({ ...fence, action: z.literal('return-withdrawn'), returnId: id, nativeRevision: revision }),
  z.strictObject({ ...fence, action: z.literal('return-confirmed'), returnId: id, nativeRevision: revision }),
  z.strictObject({ ...fence, action: z.literal('information-requested'), threadId: id.optional(), requestId: id, message: z.string().trim().min(1).max(5000) }),
  z.strictObject({ ...fence, action: z.literal('information-closed'), threadId: id.optional(), requestId: id }),
]).transform(command => 'requestId' in command
  ? { ...command, threadId: command.threadId ?? command.requestId }
  : command)

async function liveLink(db: PoolClient, scope: IntegrationScope, linkId: string, linkRevision: number) {
  const link = await latestLink(db, scope.agencyId, linkId)
  return link?.connectionId === scope.connectionId && link.active && link.revision === linkRevision
}

async function exportResponse(db: PoolClient, scope: IntegrationScope, { submissionActive, ...entry }: Export) {
  return { ...entry, linkCurrent: submissionActive && await liveLink(db, scope, entry.linkId, entry.linkRevision) }
}

export const listExports = defineEventHandler(async event => {
  const input = parse(pageQuery, getQuery(event))
  return transaction(getAuthDb(), async db => {
    const scope = await requireIntegrationAccess(event, 'submissions:read', db)
    const rows = (await portalPublisher().query<Export>(exportSelect + ' AND e.sequence>$3 ORDER BY e.sequence LIMIT $4',
      [scope.agencyId, scope.connectionId, input.after, input.limit])).rows
    const entries = []
    for (const row of rows) entries.push(await exportResponse(db, scope, row))
    return { entries, nextCursor: entries.at(-1)?.sequence ?? input.after }
  })
})

async function getExport(scope: IntegrationScope, submissionId: string, exactSequence: string) {
  const entry = (await portalPublisher().query<Export>(exportSelect + ' AND e.submission_id=$3 AND e.sequence=$4',
    [scope.agencyId, scope.connectionId, submissionId, exactSequence])).rows[0]
  if (!entry) fail(404, 'Export not found')
  return entry
}

export const readExport = defineEventHandler(async event => {
  const submissionId = param(event, 'id')
  const input = parse(detailQuery, getQuery(event))
  return transaction(getAuthDb(), async db => {
    const scope = await requireIntegrationAccess(event, 'submissions:read', db)
    return exportResponse(db, scope, await getExport(scope, submissionId, input.sequence))
  })
})

export const acknowledge = defineEventHandler(async event => {
  const submissionId = param(event, 'id')
  const input = await body(event, receipt)
  const external = await requireIntegrationAccess(event, 'submissions:ack')
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', external.agencyId)
    const scope = await requireIntegrationAccess(event, 'submissions:ack', db)
    if (scope.agencyId !== external.agencyId || scope.connectionId !== external.connectionId) fail(409, 'Connection scope changed')
    const entry = await getExport(scope, submissionId, input.sequence)
    if (entry.revision !== input.revision || entry.linkId !== input.linkId || entry.linkRevision !== input.linkRevision)
      fail(409, 'Receipt link or revision does not match export')
    const receiptKey = [scope.agencyId, scope.connectionId, submissionId, input.sequence, input.itemId]
    const stages = (await db.query<{ outcome_stage: keyof typeof stageOrder; payload: unknown }>(
      'SELECT outcome_stage,payload FROM business.receipts WHERE agency_id=$1 AND connection_id=$2 AND submission_id=$3 AND export_sequence=$4 AND item_id=$5',
      receiptKey,
    )).rows
    const stage = input.outcome.status
    const prior = stages.find(row => row.outcome_stage === stage)
    if (prior) {
      exact(prior.payload, input)
      return input
    }
    if (stages.some(row => stageOrder[row.outcome_stage] > stageOrder[stage]))
      fail(409, 'Delivery outcome cannot move backwards')
    const item = entry.kind === 'submission' ? exportedItems.parse(entry.payload).items.find(item => item.itemId === input.itemId) : undefined
    if (entry.kind === 'submission' && !item) fail(404, 'Export item not found')
    if (entry.kind !== 'submission' && input.itemId !== 'event') fail(404, 'Export event must use item ID event')
    if (input.outcome.status === 'imported') {
      if (!item || item.delivery.kind !== input.outcome.kind || !await liveLink(db, scope, input.linkId, input.linkRevision))
        fail(409, 'Native receipt does not match the current mapped item')
      const nativeId = input.outcome.nativeId
      await transaction(portalPublisher(), async portal => {
        await inheritTransactionAttribution(db, portal)
        const submission = await getScopedSubmission(portal, scope, submissionId)
        if ((submission.native_id && submission.native_id !== nativeId) || submission.revision !== input.revision)
          fail(409, 'Native target or submission revision changed')
        if (!submission.native_id && input.revision !== 1) fail(409, 'Correction requires the existing native target')
        await portal.query('UPDATE business.submissions SET native_id=$2 WHERE id=$1', [submission.id, nativeId])
      })
    }
    await db.query(
      'INSERT INTO business.receipts (agency_id,connection_id,submission_id,export_sequence,item_id,outcome_stage,payload) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [...receiptKey, stage, JSON.stringify(input)],
    )
    await auditAdminAccess(db, {
      actorId: scope.keyId, action: 'receipt.' + stage, targetId: submissionId, agencyId: scope.agencyId,
    })
    return input
  })
})

async function getScopedSubmission(db: PoolClient, scope: IntegrationScope, submissionId: string) {
  const row = (await db.query<Submission>(
    'SELECT * FROM business.submissions WHERE agency_id=$1 AND connection_id=$2 AND id=$3 FOR UPDATE',
    [scope.agencyId, scope.connectionId, submissionId],
  )).rows[0]
  if (!row) fail(404, 'Submission not found')
  return row
}

type FollowUp = z.infer<typeof followUp>
type History = { action: string; returnId: string | null; threadId: string | null; requestId: string | null; nativeRevision: number | null }

function validateTransition(input: FollowUp, history: History[]) {
  if (input.action === 'return-offered') {
    const previous = history.find(event => event.returnId !== null)
    if (previous && (previous.action !== 'return-withdrawn' || previous.returnId === input.returnId
      || previous.nativeRevision === null || previous.nativeRevision >= input.nativeRevision))
      fail(409, 'A newer return is required')
  } else if (input.action === 'return-withdrawn' || input.action === 'return-confirmed') {
    const previous = history.find(event => event.returnId !== null)
    const expected = input.action === 'return-confirmed' ? ['return-pickup'] : ['return-offered', 'return-pickup']
    const offer = history.find(event => event.returnId === input.returnId && event.action === 'return-offered')
    if (!offer?.nativeRevision || input.nativeRevision <= offer.nativeRevision
      || !previous || previous.returnId !== input.returnId || !expected.includes(previous.action))
      fail(409, 'Return action is stale')
  } else if (input.action === 'information-requested') {
    if (history.some(event => event.requestId === input.requestId)) fail(409, 'Information request already exists')
  } else if (input.action === 'information-closed') {
    const request = history.find(event => event.requestId === input.requestId)
    if (!request || request.threadId !== input.threadId || request.action === 'information-closed') fail(409, 'Information request is unavailable')
  }
}

export const projectFollowUp = defineEventHandler(async event => {
  const submissionId = param(event, 'id')
  const input = await body(event, followUp)
  const external = await requireIntegrationAccess(event, 'submissions:ack')
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', external.agencyId)
    const scope = await requireIntegrationAccess(event, 'submissions:ack', db)
    if (scope.agencyId !== external.agencyId || scope.connectionId !== external.connectionId) fail(409, 'Connection scope changed')
    if (!await liveLink(db, scope, input.linkId, input.linkRevision)) fail(409, 'Follow-up link changed')
    return transaction(portalPublisher(), async portal => {
      await inheritTransactionAttribution(db, portal)
      const submission = await getScopedSubmission(portal, scope, submissionId)
      if (submission.link_id !== input.linkId || submission.link_revision !== input.linkRevision
        || submission.native_id !== input.nativeId || (submission.native_submission_id && submission.native_submission_id !== input.nativeSubmissionId))
        fail(409, 'Follow-up native target or link changed')
      const actor = 'gcs:' + scope.connectionId
      const replay = (await portal.query<{ sequence: number; payload: unknown }>(
        "SELECT sequence,payload FROM business.follow_ups WHERE submission_id=$1 AND actor_id=$2 AND payload->>'commandId'=$3",
        [submission.id, actor, input.commandId],
      )).rows[0]
      if (replay) {
        exact(replay.payload, input)
        return { sequence: replay.sequence, revision: input.revision }
      }
      if (submission.revision !== input.revision || submission.sequence !== input.sequence) fail(409, 'Follow-up sequence changed')
      if (input.action === 'record-linked') {
        if (submission.native_submission_id) fail(409, 'Host submission link already exists')
      } else if (!submission.native_submission_id) fail(409, 'Host submission link is required')
      const history = (await portal.query<History>(
        `SELECT payload->>'action' AS action,payload->>'returnId' AS "returnId",payload->>'requestId' AS "requestId",payload->>'threadId' AS "threadId",
          (payload->>'nativeRevision')::integer AS "nativeRevision"
         FROM business.follow_ups WHERE submission_id=$1 AND revision=$2 ORDER BY sequence DESC`,
        [submission.id, input.revision],
      )).rows
      validateTransition(input, history)
      const next = input.sequence + 1
      await portal.query('UPDATE business.submissions SET sequence=$2,native_submission_id=$3 WHERE id=$1',
        [submission.id, next, input.nativeSubmissionId])
      if (input.action === 'status-changed') {
        const updated = await portal.query(
          "UPDATE business.submissions SET business_status=$2 WHERE id=$1 AND submission_state='submitted'",
          [submission.id, JSON.stringify(input.status)],
        )
        if (!updated.rowCount) fail(409, 'Submission is closed')
      }
      await portal.query('INSERT INTO business.follow_ups (submission_id,sequence,revision,actor_id,payload) VALUES ($1,$2,$3,$4,$5)',
        [submission.id, next, input.revision, actor, JSON.stringify(input)])
      return { sequence: next, revision: input.revision }
    })
  })
})

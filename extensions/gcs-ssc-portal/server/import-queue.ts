import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  defineGcsExtensionNitroPlugin, registerGcsExtensionQueueHandler
} from '@gcs-ssc/extensions/server'
import type { GcsExtensionWriteAuthorization, GcsQueueContext } from '@gcs-ssc/extensions/server'
import { sql } from 'kysely'
import { AdminResponseError, adminClient } from './admin-client.ts'
import type { Connection } from './config.ts'
import { DELIVERY_TABLE, EXPORT_TABLE, EXTENSION_KEY, readConnections } from './config.ts'
import { dueDeliveries, extensionDb, json, owner } from './database.ts'
import type { ExtensionDatabase } from './database.ts'
import { exportEntry, immutableEvidence } from './exchange.ts'
import type { ExportEntry } from './exchange.ts'
import type { ProcessingOutcome } from './host-capabilities.ts'
import { detectPortalAgreementSubmissions, projectedFollowUps, outcomeSchema, processingOutcomeSchema, receiveFinancial, receiveFollowUp } from './host-capabilities.ts'

const retryAt = sql<Date>`now() + interval '5 minutes'`

async function stage(
  db: ExtensionDatabase, authorization: GcsExtensionWriteAuthorization, connection: Connection, entry: ExportEntry
) {
  const key = { ...owner(connection), sequence: entry.sequence }
  await db.transaction().execute(async trx => {
    await authorization.lockAuthState(trx)
    if (entry.kind !== 'submission') {
      const prior = await trx.selectFrom(EXPORT_TABLE).select('sequence')
        .where(eb => eb.and({ ...owner(connection), submission_id: entry.submissionId }))
        .where('sequence', '<', entry.sequence).where(sql<string>`evidence->>'kind'`, '=', 'submission')
        .where(sql<string>`evidence->>'revision'`, '=', String(entry.revision))
        .where(sql<string>`evidence->>'linkId'`, '=', entry.linkId)
        .where(sql<string>`evidence->>'linkRevision'`, '=', String(entry.linkRevision))
        .executeTakeFirst()
      if (!prior) throw new Error('Follow-up export has no staged submission in this connection.')
    }
    const inserted = await trx.insertInto(EXPORT_TABLE)
      .values({ ...key, submission_id: entry.submissionId, evidence: json(entry) })
      .onConflict(conflict => conflict.columns(['agency_id', 'connection_id', 'sequence']).doNothing())
      .returning('sequence').executeTakeFirst()

    if (!inserted) {
      const same = await trx.selectFrom(EXPORT_TABLE).select('sequence').where(eb => eb.and(key))
        .where(sql<unknown>`evidence - 'linkCurrent'`, '=', json(immutableEvidence(entry))).executeTakeFirst()
      if (!same) throw new Error('The staged export differs from the replay.')
      return
    }
    const itemIds = entry.kind === 'submission' ? entry.payload.items.map(item => item.itemId) : ['event']
    await trx.insertInto(DELIVERY_TABLE).values(itemIds.map(item_id => ({ ...key, item_id }))).execute()
  })
}

function retryable(outcome: ProcessingOutcome): boolean {
  return (outcome.status === 'staged' || outcome.status === 'blocked') && outcome.retryable === true
}

async function importItem(input: {
  authorization: GcsExtensionWriteAuthorization
  trx: ExtensionDatabase
  connection: Connection
  client: ReturnType<typeof adminClient>
  entry: ExportEntry
  itemId: string
}): Promise<ProcessingOutcome> {
  const { authorization, trx, connection, client, entry, itemId } = input
  const source = {
    connectionId: connection.connectionId,
    submissionId: entry.submissionId,
    itemId,
    sequence: entry.sequence,
    revision: entry.revision
  }
  const requireCurrentLink = async () => {
    const live = await client.submission(entry.submissionId, entry.sequence)
    if (!isDeepStrictEqual(immutableEvidence(live), immutableEvidence(entry))) {
      throw new Error('Admin changed the immutable export.')
    }
    return live.linkCurrent
  }

  if (entry.kind !== 'submission') {
    if (!entry.linkCurrent) return { status: 'staged', reason: 'link-inactive-or-revised' }
    const prior = await trx.selectFrom(EXPORT_TABLE).select('evidence')
      .where(eb => eb.and({ ...owner(connection), submission_id: entry.submissionId }))
      .where('sequence', '<', entry.sequence)
      .where(sql<string>`evidence->>'kind'`, '=', 'submission')
      .where(sql<string>`evidence->>'revision'`, '=', String(entry.revision))
      .where(sql<string>`evidence->>'linkId'`, '=', entry.linkId)
      .where(sql<string>`evidence->>'linkRevision'`, '=', String(entry.linkRevision))
      .orderBy('sequence', 'desc').executeTakeFirstOrThrow()
    const receipt = exportEntry.parse(prior.evidence)
    if (receipt.kind !== 'submission') throw new Error('Follow-up export has no submission receipt.')
    const nativeItems = receipt.payload.items.filter(item => item.delivery.kind === 'claim' || item.delivery.kind === 'forecast')
    const nativeItem = nativeItems[0]
    if (nativeItems.length !== 1 || !nativeItem) return { status: 'blocked', reason: 'follow-up-native-item-unavailable' }
    return receiveFollowUp(authorization, trx, { source: { ...source, itemId: nativeItem.itemId }, evidence: entry.payload }, requireCurrentLink)
  }

  const { context, link, subject, items } = entry.payload
  const item = items.find(candidate => candidate.itemId === itemId)
  if (!item) throw new Error('Export has no matching submission item.')
  if (context.kind === 'opportunity') return { status: 'staged', reason: 'funding-intake-deferred' }
  if (item.delivery.kind === 'evidence') return { status: 'staged', reason: 'agreement-evidence-only' }
  if (item.delivery.kind === 'blocked') return { status: 'blocked', reason: item.delivery.reason }
  if (!entry.linkCurrent) return { status: 'staged', reason: 'link-inactive-or-revised' }
  if (items.filter(candidate => candidate.delivery.kind === 'claim' || candidate.delivery.kind === 'forecast').length > 1) {
    return { status: 'blocked', reason: 'multiple-native-items-per-submission-unsupported' }
  }
  return receiveFinancial(authorization, trx, {
    source, delivery: item.delivery, agreementId: link.contextId, streamId: context.streamId,
    proponentId: link.proponentId, subject, evidence: item, requireCurrentLink
  })
}

async function acknowledge(
  client: ReturnType<typeof adminClient>, entry: ExportEntry, itemId: string, outcome: ProcessingOutcome
) {
  const { submissionId, sequence, revision, linkId, linkRevision } = entry
  await client.acknowledge(submissionId, {
    sequence, revision, linkId, linkRevision, itemId,
    outcome: outcome.status === 'applied'
      ? { status: 'staged', reason: 'follow-up-applied-in-host' }
      : outcomeSchema.parse(outcome)
  })
  const key = createHash('sha256').update(JSON.stringify([submissionId, sequence, itemId])).digest('hex')
  const fence = { revision, linkId, linkRevision, commandId: `gcs-${key}` }
  if (outcome.status === 'imported' && revision === 1) {
    await client.projectFollowUp(submissionId, {
      ...fence, action: 'record-linked', sequence: 0, nativeId: outcome.nativeId,
      nativeSubmissionId: outcome.nativeSubmissionId
    })
  }
  if (outcome.status === 'applied' && entry.kind === 'return-pickup') {
    const current = await client.followUpFence(submissionId)
    if (current.commandIds.includes(fence.commandId)) return
    if (current.revision !== revision || current.linkId !== linkId || current.linkRevision !== linkRevision
      || current.nativeId !== entry.payload.nativeId || current.nativeSubmissionId !== entry.payload.nativeSubmissionId) {
      throw new Error('The return confirmation belongs to a superseded financial receipt.')
    }
    await client.projectFollowUp(submissionId, {
      ...fence, action: 'return-confirmed', sequence: current.sequence, nativeId: entry.payload.nativeId,
      nativeSubmissionId: entry.payload.nativeSubmissionId, returnId: entry.payload.returnId,
      nativeRevision: outcome.nativeRevision
    })
  }
}

async function importAndAcknowledge(
  db: ExtensionDatabase, authorization: GcsExtensionWriteAuthorization, connection: Connection
) {
  const client = adminClient(connection)
  for (const row of await dueDeliveries(db, connection).execute()) {
    const exportKey = { ...owner(connection), sequence: row.sequence }
    const deliveryKey = { ...exportKey, item_id: row.item_id }
    let phase = 'import'
    try {
      const persisted = await db.transaction().execute(async trx => {
        await authorization.lockAuthState(trx)
        const current = await trx.selectFrom(DELIVERY_TABLE).select('outcome').where(eb => eb.and(deliveryKey))
          .where('acknowledged_at', 'is', null).where('next_attempt_at', '<=', sql<Date>`now()`)
          .forUpdate().executeTakeFirst()
        if (!current) return

        const stored = await trx.selectFrom(EXPORT_TABLE).select('evidence')
          .where(eb => eb.and(exportKey)).executeTakeFirstOrThrow()
        const entry = exportEntry.parse(stored.evidence)
        const previous = current.outcome === null ? null : processingOutcomeSchema.parse(current.outcome)
        if (previous && !retryable(previous)) return { entry, outcome: previous }

        const outcome = await importItem({ authorization, trx, connection, client, entry, itemId: row.item_id })
        await trx.updateTable(DELIVERY_TABLE)
          .set({
            outcome: json(outcome), last_error: null,
            next_attempt_at: retryable(outcome) ? retryAt : sql<Date>`now()`
          })
          .where(eb => eb.and(deliveryKey)).execute()
        if (retryable(outcome)) return
        return { entry, outcome }
      })

      if (!persisted) continue
      phase = 'acknowledgment'
      await db.transaction().execute(async trx => {
        await authorization.lockAuthState(trx)
        const current = await trx.selectFrom(DELIVERY_TABLE).select('acknowledged_at')
          .where(eb => eb.and(deliveryKey)).forUpdate().executeTakeFirstOrThrow()
        if (current.acknowledged_at) return
        await acknowledge(client, persisted.entry, row.item_id, persisted.outcome)
        await trx.updateTable(DELIVERY_TABLE).set({ acknowledged_at: sql<Date>`now()`, last_error: null })
          .where(eb => eb.and(deliveryKey)).execute()
      })
    } catch (error) {
      const failure = error instanceof AdminResponseError ? `http-${error.status}` : 'failed'
      await db.transaction().execute(async trx => {
        await authorization.lockAuthState(trx)
        await trx.updateTable(DELIVERY_TABLE).set({
          last_error: `${phase}-${failure}`, next_attempt_at: retryAt
        }).where(eb => eb.and(deliveryKey)).where('acknowledged_at', 'is', null).execute()
      })
    }
  }
}

async function projectNativeFollowUps(db: ExtensionDatabase, authorization: GcsExtensionWriteAuthorization, connection: Connection) {
  const project = detectPortalAgreementSubmissions(authorization)?.projectFollowUps
  if (!project || connection.opportunityId) return
  const client = adminClient(connection)
  let after = ''
  while (true) {
    const candidates = await db.selectFrom(`${EXPORT_TABLE} as receipt`)
      .innerJoin(`${DELIVERY_TABLE} as delivery`, join => join
        .onRef('delivery.agency_id', '=', 'receipt.agency_id')
        .onRef('delivery.connection_id', '=', 'receipt.connection_id')
        .onRef('delivery.sequence', '=', 'receipt.sequence'))
      .select(['receipt.submission_id', 'receipt.evidence', 'delivery.item_id', 'delivery.outcome'])
      .distinctOn('receipt.submission_id')
      .where('receipt.agency_id', '=', connection.hostAgencyId)
      .where('receipt.connection_id', '=', connection.connectionId)
      .where('receipt.submission_id', '>', after)
      .where('delivery.acknowledged_at', 'is not', null)
      .where(sql<string>`delivery.outcome->>'status'`, '=', 'imported')
      .orderBy('receipt.submission_id').orderBy('receipt.sequence', 'desc').limit(25).execute()
    if (!candidates.length) return
    for (const row of candidates) {
      after = row.submission_id
      const entry = exportEntry.parse(row.evidence)
      const outcome = processingOutcomeSchema.parse(row.outcome)
      if (entry.kind !== 'submission' || outcome.status !== 'imported') continue
      try {
        const { commandIds, ...fence } = await client.followUpFence(entry.submissionId)
        if (entry.revision !== fence.revision || entry.linkId !== fence.linkId || entry.linkRevision !== fence.linkRevision
          || outcome.nativeId !== fence.nativeId || outcome.nativeSubmissionId !== fence.nativeSubmissionId) continue
        const events = await db.transaction().execute(async trx => {
          await authorization.lockAuthState(trx)
          return projectedFollowUps.parse(await project(trx, {
            source: { connectionId: connection.connectionId, submissionId: entry.submissionId,
              sequence: entry.sequence, revision: entry.revision, itemId: row.item_id },
            nativeId: fence.nativeId, nativeSubmissionId: fence.nativeSubmissionId,
          }))
        })
        const known = new Set(commandIds)
        for (const { eventId, ...event } of events) {
          const hash = createHash('sha256').update(JSON.stringify([entry.submissionId, entry.revision, eventId])).digest('hex')
          const commandId = `gcs-project-${hash}`
          if (known.has(commandId)) continue
          await client.projectFollowUp(entry.submissionId, { ...fence, ...event, commandId })
          known.add(commandId)
          fence.sequence++
        }
      } catch (error) {
        if (!(error instanceof AdminResponseError) || (error.status !== 404 && error.status !== 409)) throw error
      }
    }
  }
}

export async function syncConnection(context: GcsQueueContext, connection: Connection) {
  const db = extensionDb(context.db)
  await context.runForAgency(connection.hostAgencyId, async () => {
    const authorization = context.createWriteAuthorization(EXTENSION_KEY, connection.hostAgencyId)
    try {
      const cursor = await db.transaction().execute(async trx => {
        await authorization.lockAuthState(trx)
        const last = await trx.selectFrom(EXPORT_TABLE).select(sql<string>`sequence::text`.as('cursor'))
          .where(eb => eb.and(owner(connection))).orderBy('sequence', 'desc').limit(1).executeTakeFirst()
        return last?.cursor ?? '0'
      })
      for (const entry of await adminClient(connection).submissions(cursor)) {
        await stage(db, authorization, connection, entry)
      }
    } finally {
      await importAndAcknowledge(db, authorization, connection)
      await projectNativeFollowUps(db, authorization, connection)
    }
  })
}

export default defineGcsExtensionNitroPlugin(app => {
  registerGcsExtensionQueueHandler({
    extensionKey: EXTENSION_KEY,
    id: 'import',
    queueLevel: 1,
    async run(context) {
      const failures: string[] = []
      for (const connection of readConnections()) {
        try {
          await syncConnection(context, connection)
        } catch {
          failures.push(connection.connectionId)
        }
      }
      if (failures.length) throw new Error(`Portal synchronization failed for connections: ${failures.join(', ')}`)
    }
  }, app)
})

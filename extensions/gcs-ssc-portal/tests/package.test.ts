import { expect, test } from 'bun:test'
import { GCS_EXTENSION_SDK_VERSION } from '@gcs-ssc/extensions'
import { installGcsQueueRegistrar, isGcsExtensionUserError } from '@gcs-ssc/extensions/server'
import type { GcsQueueHandler } from '@gcs-ssc/extensions/server'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createApp, eventHandler, toNodeListener } from 'h3'
import { Kysely, sql } from 'kysely'
import { KyselyPGlite } from 'kysely-pglite'
import manifest from '../extension.config.ts'
import packageJson from '../package.json' with { type: 'json' }
import { EXPORT_TABLE, DELIVERY_TABLE, EXTENSION_KEY } from '../server/config.ts'
import type { Connection } from '../server/config.ts'
import { adminClient } from '../server/admin-client.ts'
import { projectedFollowUps } from '../server/host-capabilities.ts'
import type { PortalAgreementSubmissionsV1 } from '../server/host-capabilities.ts'
import { extensionDb } from '../server/database.ts'
import queue, { syncConnection } from '../server/import-queue.ts'
import migration from '../server/migrations/0001_delivery.ts'
import publishContext from '../server/api/publish-context.post.ts'
import publishAgencyContext from '../server/api/publish-agency-context.post.ts'
import statusRoute from '../server/api/status.get.ts'

test('a host projection preserves applicant-visible reviewer names on requests and returns', () => {
  const events = [
    { action: 'information-requested', eventId: 'event-1', threadId: 'thread-1', requestId: 'request-1', message: 'Please confirm costs.', reviewerName: ' Morgan Lee ' },
    { action: 'return-offered', eventId: 'event-2', returnId: 'return-1', nativeRevision: 1, message: 'Please revise costs.', reviewerName: 'Samira Roy' },
  ] as const
  expect(projectedFollowUps.parse(events)).toEqual([{ ...events[0], reviewerName: 'Morgan Lee' }, events[1]])
  expect(projectedFollowUps.safeParse([{ ...events[0], reviewerName: '  ' }]).success).toBe(false)
})

test('the public SDK loads the manifest and registers the owning queue', () => {
  expect(GCS_EXTENSION_SDK_VERSION).toBe('0.4.0')
  expect(manifest.sdkVersion).toBe('^0.4.0')
  expect(packageJson.peerDependencies['@gcs-ssc/extensions']).toBe(manifest.sdkVersion)
  expect(manifest.requiredHostCapabilities).toContain('extension-lifecycle-hooks')
  expect(manifest.auditOwnership?.map(rule => rule.table)).toEqual([EXPORT_TABLE, DELIVERY_TABLE])

  const app = { hooks: { hook() {} } }
  const handlers: GcsQueueHandler[] = []
  installGcsQueueRegistrar(app, { register: handler => { handlers.push(handler) } })
  queue(app)
  expect(handlers.map(handler => handler.id)).toEqual(['gcs-ssc-portal:import'])
})

const connection = {
  hostAgencyId: '1',
  agencyId: 'admin-agency',
  connectionId: 'portal-connection',
  token: `gcs_${'a'.repeat(43)}`
}
const claim = {
  kind: 'claim',
  payload: {
    agreementId: '2', streamId: '3', applicantRecipientId: '4', fiscalYearId: '5',
    periodStart: 0, periodEnd: 2, isFinalForYear: false, receivedDate: '2026-12-02',
    lineItems: [
      { sourceLineId: 'line-a', budgetLineItemId: '6', description: 'Personnel', amount: { currency: 'CAD', amount: '12000' } }
    ]
  }
}
const forecast = {
  kind: 'forecast',
  payload: {
    agreementId: '2', streamId: '3', applicantRecipientId: '4', fiscalYearId: '5',
    lineItems: [{ budgetLineItemId: '6', month: 0, amount: { currency: 'CAD', amount: '15000' } }]
  }
}

function submission(sequence: string, subject: string, delivery: object, attempt = 1) {
  return {
    sequence, submissionId: `submission-${subject}`, revision: attempt, kind: 'submission',
    linkId: 'link-1', linkRevision: 1, linkCurrent: true,
    createdAt: '2026-12-02T15:00:00.000Z',
    payload: {
      formatVersion: 1, submissionId: `submission-${subject}`, revision: attempt, agencyId: connection.agencyId,
      subject, context: { kind: subject === 'application' ? 'opportunity' : 'agreement', streamId: '3' },
      link: { id: 'link-1', revision: 1, contextId: '2', proponentId: '4', connectionId: connection.connectionId },
      items: [{
        itemId: 'form-a', formId: 'form-a', formRevision: 3, definition: { name: 'Pinned form' },
        answers: { question: 'Retain evidence' }, attachments: [{ id: 'attachment-id', name: 'evidence.txt' }], delivery
      }]
    }
  }
}

async function withDatabase<T>(test: (db: Kysely<unknown>) => Promise<T>) {
  const { dialect } = await KyselyPGlite.create()
  const db = new Kysely({ dialect })
  try {
    await sql`CREATE SCHEMA extensions`.execute(db)
    await migration.up(db)
    return await test(db)
  } finally {
    await db.destroy()
  }
}

test('stages current-host evidence, persists outcome before ack, and retries an exact receipt', async () => {
  await withDatabase(async rawDb => {
    const db = extensionDb(rawDb)
    const claimEntry = submission('1', 'claim', claim)
    const entries = [
      claimEntry, submission('2', 'forecast', forecast),
      submission('3', 'agreement', { kind: 'evidence' }), submission('4', 'application', { kind: 'evidence' }),
      {
        sequence: '5', submissionId: 'submission-claim', revision: 1, kind: 'information-reply',
        linkId: 'link-1', linkRevision: 1, linkCurrent: true,
        payload: {
          action: 'information-reply', submissionId: 'submission-claim', revision: 1, sequence: 2,
          nativeId: '28', nativeSubmissionId: '27', nativeRevision: null, linkId: 'link-1', linkRevision: 1,
          commandId: 'reply-1', requestId: 'request-1', message: 'reply evidence'
        }
      }
    ]
    const receipts: unknown[] = []
    let preauthorized = 0
    let nativeDraftCalls = 0
    let failFirst = true
    let lastCursor = ''
    const server = Bun.serve({
      hostname: '127.0.0.1', port: 0,
      async fetch(request) {
        const url = new URL(request.url)
        expect(request.headers.get('authorization')).toBe(`Bearer ${connection.token}`)
        if (url.pathname.endsWith('/receipts')) {
          const receipt: unknown = await request.json()
          receipts.push(receipt)
          if (failFirst) {
            failFirst = false
            return new Response('lost confirmation', { status: 503 })
          }
          return Response.json(receipt)
        }
        if (url.pathname.endsWith('/submission-claim')) {
          expect(url.searchParams.get('sequence')).toBe('1')
          return Response.json(entries[0])
        }
        lastCursor = url.searchParams.get('after') ?? ''
        const pending = entries.filter(entry => BigInt(entry.sequence) > BigInt(lastCursor))
        return Response.json({ entries: pending, nextCursor: pending.at(-1)?.sequence ?? lastCursor })
      }
    })
    const configured = { ...connection, origin: server.url.origin }
    const sync = () => syncConnection({
      db: rawDb,
      runForAgency: (agency, operation) => {
        expect(agency).toBe(connection.hostAgencyId)
        return operation()
      },
      createWriteAuthorization: (key, agency) => {
        expect(key).toBe(manifest.key)
        expect(agency).toBe(connection.hostAgencyId)
        return {
          async lockAuthState(trx) {
            expect(trx).toBeInstanceOf(Kysely)
            preauthorized++
          },
          async authorizeCurrentEntity() {},
          async createAgreementClaim() {
            nativeDraftCalls++
            throw new Error('Unexpected Draft creation')
          },
          async createAgreementForecast() {
            nativeDraftCalls++
            throw new Error('Unexpected Draft creation')
          }
        }
      }
    }, configured)

    try {
      expect<unknown>((await adminClient(configured).submission('submission-claim', '1')).payload).toEqual(claimEntry.payload)
      await sync()
      expect(lastCursor).toBe('0')
      expect(preauthorized).toBeGreaterThan(0)
      expect(nativeDraftCalls).toBe(0)
      const evidence = await db.selectFrom(EXPORT_TABLE).select('evidence')
        .where('sequence', '=', '1').executeTakeFirstOrThrow()
      expect(evidence.evidence).toEqual(entries[0])
      const deliveries = await db.selectFrom(DELIVERY_TABLE).selectAll().orderBy('sequence').execute()
      expect(deliveries.map(row => row.outcome)).toEqual([
        { status: 'staged', reason: 'agreement-submission-receipt-sdk-unavailable', retryable: true },
        { status: 'staged', reason: 'agreement-submission-receipt-sdk-unavailable', retryable: true },
        { status: 'staged', reason: 'agreement-evidence-only' },
        { status: 'staged', reason: 'funding-intake-deferred' },
        { status: 'staged', reason: 'information-reply-sdk-unavailable', retryable: true }
      ])
      expect(deliveries[0]?.acknowledged_at).toBeNull()
      expect(deliveries[1]?.acknowledged_at).toBeNull()
      expect(deliveries[2]?.last_error).toBe('acknowledgment-http-503')
      expect(deliveries[2]?.acknowledged_at).toBeNull()
      expect(deliveries[3]?.acknowledged_at).toBeInstanceOf(Date)
      expect(receipts).toHaveLength(2)

      await db.updateTable(DELIVERY_TABLE).set({ next_attempt_at: new Date(0) }).execute()
      await sync()
      expect(lastCursor).toBe('5')
      expect(receipts).toHaveLength(3)
      expect(receipts[2]).toEqual(receipts[0])
      expect(await db.selectFrom(EXPORT_TABLE).selectAll().execute()).toHaveLength(5)

      const status = await statusRoute({ context: { $db: rawDb, params: { agencyId: '1' } } })
      expect(status.deliveries).toHaveLength(5)
      expect(status.deliveries.every(row => !('evidence' in row))).toBe(true)
      expect(await statusRoute({ context: { $db: rawDb, params: { agencyId: '99' } } }))
        .toMatchObject({ deliveries: [] })
    } finally {
      await server.stop(true)
    }
  })
}, 20_000)

test('reprocesses a deferred financial item when the future SDK becomes available', async () => {
  await withDatabase(async db => {
    const entries = [submission('1', 'claim', claim)]
    const results: unknown[] = []
    const receipts: unknown[] = []
    const links: unknown[] = []
    let capable = false
    let blocked = true
    let revoked = false
    const server = Bun.serve({
      hostname: '127.0.0.1', port: 0,
      async fetch(request) {
        const url = new URL(request.url)
        if (url.pathname.endsWith('/receipts')) {
          const receipt: unknown = await request.json()
          receipts.push(receipt)
          return Response.json(receipt)
        }
        if (url.pathname.endsWith('/follow-ups')) {
          links.push(await request.json())
          return Response.json({ revision: 1, sequence: 1 })
        }
        if (url.searchParams.has('sequence')) {
          const exact = entries.find(entry => entry.sequence === url.searchParams.get('sequence'))
          return Response.json(exact ? { ...exact, linkCurrent: !revoked } : null)
        }
        const cursor = url.searchParams.get('after') ?? '0'
        const pending = entries.filter(entry => BigInt(entry.sequence) > BigInt(cursor))
        return Response.json({ entries: pending, nextCursor: pending.at(-1)?.sequence ?? cursor })
      }
    })
    const configured: Connection = { ...connection, origin: server.url.origin }
    const sync = () => syncConnection({
      db,
      runForAgency: (_agency, operation) => operation(),
      createWriteAuthorization: key => {
        expect(key).toBe(EXTENSION_KEY)
        let authorizedTransaction: unknown
        const authorization = {
          async lockAuthState(trx: unknown) { authorizedTransaction = trx },
          async authorizeCurrentEntity() {}
        }
        if (!capable) return authorization
        return {
          ...authorization,
          portalAgreementSubmissionsV1: {
            async receive(trx, command) {
              expect(trx).toBe(authorizedTransaction)
              expect(trx).toBeInstanceOf(Kysely)
              results.push(command)
              if (blocked) return { status: 'blocked', reason: 'assignment-required' }
              return { status: 'received', agreementSubmissionId: '27', targetId: '28' }
            }
          } satisfies Pick<PortalAgreementSubmissionsV1, 'receive'>
        }
      }
    }, configured)
    const ledger = extensionDb(db)
    const resume = () => ledger.updateTable(DELIVERY_TABLE).set({ next_attempt_at: new Date(0) }).execute()

    try {
      await sync()
      expect(receipts).toHaveLength(0)
      expect(results).toHaveLength(0)
      expect((await ledger.selectFrom(DELIVERY_TABLE).select('outcome').executeTakeFirstOrThrow()).outcome)
        .toEqual({ status: 'staged', reason: 'agreement-submission-receipt-sdk-unavailable', retryable: true })

      capable = true
      await resume()
      await sync()
      expect(receipts).toHaveLength(0)
      expect((await ledger.selectFrom(DELIVERY_TABLE).select('outcome').executeTakeFirstOrThrow()).outcome)
        .toEqual({ status: 'blocked', reason: 'assignment-required', retryable: true })

      blocked = false
      await resume()
      await sync()
      expect(results).toHaveLength(2)
      expect(results[1]).toMatchObject({ source: { submissionId: 'submission-claim', itemId: 'form-a', revision: 1 } })
      expect(receipts).toHaveLength(1)
      expect(receipts[0]).toMatchObject({ outcome: { status: 'imported', kind: 'claim', nativeId: '28' } })
      expect(links).toHaveLength(1)
      expect(links[0]).toMatchObject({ action: 'record-linked', nativeId: '28', nativeSubmissionId: '27' })

      entries.push(submission('2', 'claim', claim, 2))
      await sync()
      expect(results).toHaveLength(3)
      expect(results[2]).toMatchObject({ source: { submissionId: 'submission-claim', itemId: 'form-a', revision: 2 } })
      expect(receipts).toHaveLength(2)
      expect(links).toHaveLength(1)

      revoked = true
      entries.push(submission('3', 'forecast', forecast))
      await sync()
      expect(results).toHaveLength(3)
      expect(receipts[2]).toMatchObject({ outcome: { status: 'staged', reason: 'link-inactive-or-revised' } })
    } finally {
      await server.stop(true)
    }
  })
}, 20_000)

test('publishes only the funding opportunity bound by SDK route context and connection', async () => {
  await withDatabase(async db => {
    const pushes: unknown[] = []
    const server = Bun.serve({
      hostname: '127.0.0.1', port: 0,
      async fetch(request) {
        expect(request.headers.get('authorization')).toBe(`Bearer ${connection.token}`)
        expect(new URL(request.url).pathname).toBe('/v1/integration/context-batches')
        pushes.push(await request.json())
        return Response.json({ batchId: 'batch-1', sourceRevision: 1 })
      }
    })
    const configured = { ...connection, origin: server.url.origin, opportunityId: '9' }
    const saved = process.env.GCS_SSC_PORTAL_CONNECTIONS
    process.env.GCS_SSC_PORTAL_CONNECTIONS = JSON.stringify([configured])
    let locked: unknown
    let owningAgency = '2'
    const app = createApp().use(eventHandler(async event => {
      const context: Parameters<typeof publishContext>[0]['context'] = {
        ...event.context, $db: db,
        params: { agencyId: '1', opportunityId: '9' },
        gcsExtension: {
          config: {}, agencyConfig: {},
          entity: { agencyId: owningAgency, ownerId: '9' },
          writeAuthorization: {
            async lockAuthState(trx) { locked = trx },
            async authorizeCurrentEntity() {},
            async projectFundingOpportunity(trx, opportunityId) {
              expect(trx).toBe(locked)
              expect(opportunityId).toBe('9')
              const name = { nameEn: 'Participation', nameFr: 'Participation' }
              const stream = { id: '3', ...name }
              return {
                sourceSystem: 'gcs-ssc', foreignSystemId: opportunityId,
                opportunityId, active: true, editable: true,
                agency: { id: '1', ...name }, program: { id: '8', ...name }, stream, streams: [stream],
                ...name, objectiveEn: 'Funding', objectiveFr: 'Financement',
                startDate: '2026-11-28', startTime: '09:30:00.000000',
                endDate: '2027-04-19', endTime: '16:00:00.500000'
              }
            }
          }
        }
      }
      try {
        return await publishContext(Object.assign(event, { context }))
      } catch (error) {
        if (isGcsExtensionUserError(error)) return new Response(null, { status: error.statusCode })
        throw error
      }
    }))
    const host = createServer(toNodeListener(app))
    host.listen(0, '127.0.0.1')
    await once(host, 'listening')
    const address = host.address()
    if (!address || typeof address === 'string') throw new Error('No host test listener.')
    const request = () => fetch(`http://127.0.0.1:${address.port}/publish-context`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Connection: 'close' },
      body: JSON.stringify({ connectionId: configured.connectionId, batchId: 'batch-1', sourceRevision: 1 })
    })
    try {
      expect((await request()).status).toBe(404)
      expect(pushes).toHaveLength(0)
      owningAgency = '1'
      expect(await (await request()).json()).toEqual({ batchId: 'batch-1', sourceRevision: 1, contextId: 'opportunity-9' })
      expect(pushes).toEqual([{
        batchId: 'batch-1', sourceRevision: 1, contexts: [{
          id: 'opportunity-9', context: {
            kind: 'opportunity', title: { en: 'Participation', fr: 'Participation' }, streamId: '3',
            program: { id: '8', title: { en: 'Participation', fr: 'Participation' } },
            streamTitle: { en: 'Participation', fr: 'Participation' },
            opensAt: '2026-11-28T09:30:00.000Z', closesAt: '2027-04-19T16:00:00.500Z', proponentIds: []
          }
        }]
      }])
    } finally {
      await new Promise<void>((resolve, reject) => host.close(error => error ? reject(error) : resolve()))
      if (saved === undefined) delete process.env.GCS_SSC_PORTAL_CONNECTIONS
      else process.env.GCS_SSC_PORTAL_CONNECTIONS = saved
      await server.stop(true)
    }
  })
}, 20_000)

test('publishes an agency snapshot only through its authorized future host projection', async () => {
  await withDatabase(async db => {
    const pushes: unknown[] = []
    const projected = {
      agencyId: '1', sourceRevision: 2, contexts: [{ id: '11', context: { kind: 'agreement' } }]
    }
    const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
      expect(request.headers.get('authorization')).toBe(`Bearer ${connection.token}`)
      pushes.push(await request.json())
      return Response.json({ batchId: 'agency-batch', sourceRevision: 2 })
    } })
    const original = process.env.GCS_SSC_PORTAL_CONNECTIONS
    process.env.GCS_SSC_PORTAL_CONNECTIONS = JSON.stringify([{ ...connection, origin: server.url.origin }])
    let capable = false
    let scopeAgencyId = '2'
    let transaction: unknown
    const baseAuthorization = {
      async lockAuthState(db: unknown) { transaction = db },
      async authorizeCurrentEntity(db: unknown) { expect(db).toBe(transaction) }
    }
    const futureAuthorization = {
      ...baseAuthorization,
      async projectPortalAgencyContextV1(db: unknown, agencyId: string) {
        expect(db).toBe(transaction)
        expect(agencyId).toBe('1')
        return projected
      }
    }
    const app = createApp().use(eventHandler(async event => {
      const context: Parameters<typeof publishAgencyContext>[0]['context'] = {
        ...event.context, $db: db, params: { agencyId: '1' },
        gcsExtension: {
          config: {}, agencyConfig: {}, agency: { scope: { type: 'agency', agencyId: scopeAgencyId } },
          writeAuthorization: capable ? futureAuthorization : baseAuthorization
        }
      }
      try {
        return await publishAgencyContext(Object.assign(event, { context }))
      } catch (error) {
        if (isGcsExtensionUserError(error)) return new Response(null, { status: error.statusCode })
        throw error
      }
    }))
    const host = createServer(toNodeListener(app))
    host.listen(0, '127.0.0.1')
    await once(host, 'listening')
    const address = host.address()
    if (!address || typeof address === 'string') throw new Error('No host test listener.')
    const request = () => fetch(`http://127.0.0.1:${address.port}/publish-agency-context`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Connection: 'close' },
      body: JSON.stringify({ connectionId: connection.connectionId, batchId: 'agency-batch' })
    })
    try {
      expect((await request()).status).toBe(404)
      scopeAgencyId = '1'
      expect((await request()).status).toBe(501)
      expect(pushes).toHaveLength(0)
      capable = true
      expect(await (await request()).json()).toEqual({ batchId: 'agency-batch', sourceRevision: 2 })
      expect(pushes).toEqual([{ batchId: 'agency-batch', sourceRevision: 2, contexts: projected.contexts }])
    } finally {
      await new Promise<void>((resolve, reject) => host.close(error => error ? reject(error) : resolve()))
      if (original === undefined) delete process.env.GCS_SSC_PORTAL_CONNECTIONS
      else process.env.GCS_SSC_PORTAL_CONNECTIONS = original
      await server.stop(true)
    }
  })
}, 20_000)

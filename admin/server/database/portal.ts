import { Kysely, PostgresDialect } from 'kysely'
import { inheritTransactionAttribution } from 'gcs-common-audit'
import type { H3Event } from 'h3'
import type { Pool, PoolClient } from 'pg'
import { requireAdminAccess } from '../auth/access'
import { getAuthDb } from '../auth/runtime'
import { lock, transaction } from './transaction'
import { businessPool } from './audit'
import { fail } from '../domain/http'

let publisher: Pool | undefined

export function portalPublisher() {
  const connectionString = process.env.ADMIN_PORTAL_DATABASE_URL
  if (!connectionString) fail(503, 'Portal publisher is unavailable')
  publisher ??= businessPool({ connectionString, connectionTimeoutMillis: 5_000 }, 'portal')
  return publisher
}

let reader: Kysely<unknown> | undefined

export function portalPublicationReader() {
  return reader ??= new Kysely({ dialect: new PostgresDialect({ pool: portalPublisher() }) })
}

type AgencyActor = Awaited<ReturnType<typeof requireAdminAccess>>

export function agencyTransaction<T>(
  event: H3Event, agencyId: string,
  run: (portal: PoolClient, admin: PoolClient, actor: AgencyActor) => Promise<T>,
) {
  return transaction(getAuthDb(), async admin => {
    await lock(admin, 'agency', agencyId)
    const actor = await requireAdminAccess(event, { action: 'write', agencyId }, admin)
    return transaction(portalPublisher(), async portal => {
      await inheritTransactionAttribution(admin, portal)
      return run(portal, admin, actor)
    })
  })
}

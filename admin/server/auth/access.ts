import { attributeTransaction, auditActor } from '@gcs-ssc-portal-portail/audit'
import { createHash } from 'node:crypto'
import { createError, getHeader } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { adminAccessAllowed } from '@gcs-ssc-portal-portail/authorization'
import type { AdminAccess, AdminRole, IntegrationOperation } from '@gcs-ssc-portal-portail/authorization'
import type { AgencySource } from './agencies'
import { requireIdentity } from './request'
import { getAuthDb } from './runtime'

export async function requireAdminAccess(event: H3Event, access: AdminAccess, transaction?: PoolClient) {
  const user = await requireIdentity(event, transaction)
  const db = transaction ?? getAuthDb()
  const root = await db.query(
    'SELECT user_id FROM admin_root WHERE user_id = $1',
    [user.id]
  )
  const isRoot = Boolean(root.rowCount)
  let grant: { agencyId: string, role: AdminRole } | undefined
  if (!isRoot && 'agencyId' in access) {
    const { rows } = await db.query<{ agencyId: string, role: AdminRole }>(
      'SELECT agency_id AS "agencyId", role FROM admin_agency_grant WHERE user_id = $1 AND agency_id = $2 FOR SHARE',
      [user.id, access.agencyId]
    )
    grant = rows[0]
  }

  if (!adminAccessAllowed(access, { isRoot, grant })) {
    throw createError({ statusCode: 403, statusMessage: 'Admin access denied' })
  }
  if ('agencyId' in access) {
    const agency = await db.query<{ source: AgencySource }>('SELECT source FROM admin_agency WHERE id = $1', [access.agencyId])
    if (!agency.rows[0]) throw createError({ statusCode: 404, statusMessage: 'Agency not found' })
    return { userId: user.id, isRoot, agencySource: agency.rows[0].source }
  }
  return { userId: user.id, isRoot }
}

export function integrationTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function requireIntegrationAccess(event: H3Event, operation: IntegrationOperation, transaction?: PoolClient) {
  const authorization = getHeader(event, 'authorization')
  const token = /^Bearer (gcs_[A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1]
  if (!token) throw createError({ statusCode: 401, statusMessage: 'Integration key required' })
  const db = transaction ?? getAuthDb()

  const { rows } = await db.query<{
    keyId: string
    agencyId: string
    connectionId: string
    operations: IntegrationOperation[]
  }>(
    `SELECT id AS "keyId", agency_id AS "agencyId", connection_id AS "connectionId", operations
     FROM agency_integration_key WHERE token_hash = $1 AND revoked_at IS NULL FOR SHARE`,
    [integrationTokenHash(token)]
  )
  const key = rows[0]
  if (!key) throw createError({ statusCode: 401, statusMessage: 'Invalid integration key' })
  if (!key.operations.includes(operation)) {
    throw createError({ statusCode: 403, statusMessage: 'Integration operation denied' })
  }
  const actorId = 'integration:' + key.keyId
  auditActor(event, actorId)
  if (transaction) await attributeTransaction(transaction, event, actorId)
  return { keyId: key.keyId, agencyId: key.agencyId, connectionId: key.connectionId }
}

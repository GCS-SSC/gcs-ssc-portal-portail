import type { AdminRole, IntegrationOperation } from '../../../shared/auth/admin'
import type { Pool, PoolClient } from 'pg'

type AgencyGrantTarget = { userId: string; agencyId: string }
type AgencyGrantRow = { agencyId: string; role: AdminRole }
export type ActiveIntegrationKey = {
  keyId: string
  agencyId: string
  connectionId: string
  operations: IntegrationOperation[]
}

export async function readAdminRoot(db: Pool | PoolClient, userId: string): Promise<boolean> {
  const root = await db.query('SELECT user_id FROM admin_root WHERE user_id = $1', [userId])
  return Boolean(root.rowCount)
}

export async function readAgencyGrant(db: Pool | PoolClient, { userId, agencyId }: AgencyGrantTarget) {
  const { rows } = await db.query<AgencyGrantRow>(
    'SELECT agency_id AS "agencyId", role FROM admin_agency_grant WHERE user_id = $1 AND agency_id = $2 FOR SHARE',
    [userId, agencyId],
  )
  return rows[0]
}

export async function agencyExists(db: Pool | PoolClient, agencyId: string) {
  return Boolean((await db.query('SELECT id FROM admin_agency WHERE id = $1', [agencyId])).rowCount)
}

export async function readActiveIntegrationKey(db: Pool | PoolClient, tokenHash: string) {
  const { rows } = await db.query<ActiveIntegrationKey>(
    `SELECT id AS "keyId", agency_id AS "agencyId", connection_id AS "connectionId", operations
     FROM agency_integration_key WHERE token_hash = $1 AND revoked_at IS NULL FOR SHARE`,
    [tokenHash],
  )
  return rows[0]
}

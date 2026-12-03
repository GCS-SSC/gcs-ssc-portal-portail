import { defineEventHandler, setHeader } from 'h3'
import { requireAdminAccess } from '../../../auth/access'
import { getAuthDb } from '../../../auth/runtime'

export default defineEventHandler(async (event) => {
  await requireAdminAccess(event, { action: 'manage-access' })
  setHeader(event, 'Cache-Control', 'no-store')
  const db = getAuthDb()
  const [accounts, grants, keys] = await Promise.all([
    db.query(`SELECT u.id, u.name, u.email, r.user_id IS NOT NULL AS "isRoot"
      FROM "user" u LEFT JOIN admin_root r ON r.user_id = u.id ORDER BY u.name, u.id`),
    db.query(`SELECT agency_id AS "agencyId", user_id AS "userId", role
      FROM admin_agency_grant ORDER BY agency_id, user_id`),
    db.query(`SELECT id, agency_id AS "agencyId", connection_id AS "connectionId", operations,
      issued_at AS "issuedAt", revoked_at AS "revokedAt" FROM agency_integration_key ORDER BY issued_at DESC, id`)
  ])
  return { accounts: accounts.rows, grants: grants.rows, keys: keys.rows }
})

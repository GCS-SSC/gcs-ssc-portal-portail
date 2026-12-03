import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireAdminAccess } from '../../../../auth/access'
import { auditAdminAccess } from '../../../../auth/accounts'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const keyId = getRouterParam(event, 'keyId')
  if (!keyId) throw createError({ statusCode: 404, statusMessage: 'Key not found' })
  return withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    const { rows } = await db.query<{ agencyId: string }>(
      `UPDATE agency_integration_key SET revoked_at = now()
       WHERE id = $1 AND revoked_at IS NULL RETURNING agency_id AS "agencyId"`,
      [keyId]
    )
    const key = rows[0]
    if (key) {
      await auditAdminAccess(db, { actorId: actor.userId, action: 'key.revoke', targetId: keyId, agencyId: key.agencyId })
    } else {
      const existing = await db.query('SELECT id FROM agency_integration_key WHERE id = $1', [keyId])
      if (!existing.rowCount) throw createError({ statusCode: 404, statusMessage: 'Key not found' })
    }
    return { revoked: true }
  })
})

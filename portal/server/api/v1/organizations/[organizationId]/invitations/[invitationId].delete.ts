import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requirePortalAccess } from '../../../../../auth/access'
import { auditPortalAccess, organizationIdFrom, scopeId, withOrganizationOwner } from '../../../../../auth/organizations'
import { requireSameOrigin } from '../../../../../auth/request'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const organizationId = organizationIdFrom(event)
  await requirePortalAccess(event, { action: 'manage-members', organizationId })
  const target = scopeId.safeParse(getRouterParam(event, 'invitationId'))
  if (!target.success) throw createError({ statusCode: 400, statusMessage: 'Invalid invitation identifier' })
  const invitationId = target.data

  return withOrganizationOwner(event, organizationId, async (db, actorId) => {
    const updated = await db.query(
      `UPDATE portal_invitation SET revoked_at = now() WHERE organization_id = $1 AND id = $2
       AND accepted_at IS NULL AND revoked_at IS NULL`,
      [organizationId, invitationId]
    )
    if (updated.rowCount) {
      await auditPortalAccess(db, { actorId, organizationId, action: 'invitation.revoke', targetId: invitationId })
    }
    return { revoked: true }
  })
})

import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requirePortalAccess } from '../../../../../auth/access'
import { auditPortalAccess, organizationIdFrom, scopeId, withOrganizationOwner } from '../../../../../auth/organizations'
import { requireSameOrigin } from '../../../../../auth/request'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const organizationId = organizationIdFrom(event)
  await requirePortalAccess(event, { action: 'manage-members', organizationId })
  const target = scopeId.safeParse(getRouterParam(event, 'userId'))
  if (!target.success) throw createError({ statusCode: 400, statusMessage: 'Invalid member identifier' })
  const userId = target.data

  return withOrganizationOwner(event, organizationId, async (db, actorId) => {
    if (userId === actorId) throw createError({ statusCode: 409, statusMessage: 'Transfer ownership before removing the owner' })
    const result = await db.query('DELETE FROM portal_membership WHERE organization_id = $1 AND user_id = $2', [organizationId, userId])
    if (result.rowCount) await auditPortalAccess(db, { actorId, organizationId, action: 'member.remove', targetId: userId })
    return { removed: true }
  })
})

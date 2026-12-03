import { createError, defineEventHandler, readValidatedBody } from 'h3'
import { z } from 'zod'
import { requirePortalAccess } from '../../../../auth/access'
import { auditPortalAccess, organizationIdFrom, scopeId, withOrganizationOwner } from '../../../../auth/organizations'
import { requireSameOrigin } from '../../../../auth/request'

const bodySchema = z.strictObject({ userId: scopeId })

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const organizationId = organizationIdFrom(event)
  await requirePortalAccess(event, { action: 'manage-members', organizationId })
  const { userId } = await readValidatedBody(event, bodySchema.parse)
  return withOrganizationOwner(event, organizationId, async (db, actorId) => {
    if (userId !== actorId) {
      await db.query("UPDATE portal_membership SET role = 'member' WHERE organization_id = $1 AND user_id = $2", [organizationId, actorId])
      const updated = await db.query(
        "UPDATE portal_membership SET role = 'owner' WHERE organization_id = $1 AND user_id = $2",
        [organizationId, userId]
      )
      if (!updated.rowCount) throw createError({ statusCode: 404, statusMessage: 'Member not found' })
      await auditPortalAccess(db, { actorId, organizationId, action: 'owner.transfer', targetId: userId })
    }
    return { ownerId: userId }
  })
})

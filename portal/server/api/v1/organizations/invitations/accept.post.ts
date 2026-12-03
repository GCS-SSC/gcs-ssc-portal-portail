import { createError, defineEventHandler, readValidatedBody } from 'h3'
import { z } from 'zod'
import { requirePortalAccess } from '../../../../auth/access'
import { auditPortalAccess, invitationTokenHash, lockOrganization } from '../../../../auth/organizations'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'
import { getAuthDb } from '../../../../auth/runtime'

const bodySchema = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const user = await requirePortalAccess(event, { action: 'identity' })
  const { token } = await readValidatedBody(event, bodySchema.parse)
  const hash = invitationTokenHash(token)
  const { rows } = await getAuthDb().query<{ organizationId: string }>(
    'SELECT organization_id AS "organizationId" FROM portal_invitation WHERE token_hash = $1 AND email = $2',
    [hash, user.email]
  )
  const invitation = rows[0]
  if (!invitation) throw createError({ statusCode: 404, statusMessage: 'Invitation unavailable' })
  const { organizationId } = invitation

  return withAuthTransaction(async (db) => {
    await lockOrganization(db, organizationId)
    const actor = await requirePortalAccess(event, { action: 'identity' }, db)
    const accepted = await db.query<{ id: string }>(
      `UPDATE portal_invitation SET accepted_at = now() WHERE token_hash = $1 AND organization_id = $2 AND email = $3
       AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING id`,
      [hash, organizationId, actor.email]
    )
    const acceptedInvitation = accepted.rows[0]
    if (!acceptedInvitation) throw createError({ statusCode: 404, statusMessage: 'Invitation unavailable' })
    await db.query(
      "INSERT INTO portal_membership (organization_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING",
      [organizationId, actor.userId]
    )
    await auditPortalAccess(db, { actorId: actor.userId, organizationId, action: 'invitation.accept', targetId: acceptedInvitation.id })
    return { organizationId }
  })
})

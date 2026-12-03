import { randomBytes, randomUUID } from 'node:crypto'
import { createError, defineEventHandler, readValidatedBody, setHeader, setResponseStatus } from 'h3'
import { z } from 'zod'
import { requirePortalAccess } from '../../../../../auth/access'
import { auditPortalAccess, invitationTokenHash, organizationIdFrom, withOrganizationOwner } from '../../../../../auth/organizations'
import { requireSameOrigin } from '../../../../../auth/request'

const bodySchema = z.strictObject({ email: z.email().max(254).transform(email => email.toLowerCase()) })

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const organizationId = organizationIdFrom(event)
  await requirePortalAccess(event, { action: 'manage-members', organizationId })
  const { email } = await readValidatedBody(event, bodySchema.parse)
  const id = randomUUID()
  const token = randomBytes(32).toString('base64url')
  const invitation = await withOrganizationOwner(event, organizationId, async (db, actorId) => {
    const existing = await db.query(
      'SELECT m.user_id FROM portal_membership m JOIN "user" u ON u.id = m.user_id WHERE m.organization_id = $1 AND u.email = $2',
      [organizationId, email]
    )
    if (existing.rowCount) throw createError({ statusCode: 409, statusMessage: 'Recipient is already a member' })
    await db.query(
      `UPDATE portal_invitation SET revoked_at = now() WHERE organization_id = $1 AND email = $2
       AND accepted_at IS NULL AND revoked_at IS NULL`,
      [organizationId, email]
    )
    const { rows } = await db.query<{ expiresAt: Date }>(
      `INSERT INTO portal_invitation (id, organization_id, email, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '7 days') RETURNING expires_at AS "expiresAt"`,
      [id, organizationId, email, invitationTokenHash(token)]
    )
    await auditPortalAccess(db, { actorId, organizationId, action: 'invitation.issue', targetId: id })
    return { id, token, expiresAt: rows[0]?.expiresAt }
  })
  setHeader(event, 'Cache-Control', 'no-store')
  setResponseStatus(event, 201)
  return invitation
})

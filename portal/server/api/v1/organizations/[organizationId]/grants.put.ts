import { createError, defineEventHandler, readValidatedBody } from 'h3'
import { portalRoles } from '@gcs-ssc-portal-portail/authorization'
import { z } from 'zod'
import { requirePortalAccess } from '../../../../auth/access'
import { auditPortalAccess, organizationIdFrom, scopeId, withOrganizationOwner } from '../../../../auth/organizations'
import { requireSameOrigin } from '../../../../auth/request'

const grant = { userId: scopeId, agencyId: scopeId, subject: scopeId, role: z.enum(portalRoles).nullable() }
const bodySchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...grant, kind: z.literal('agreement'), recordId: scopeId }),
  z.strictObject({ ...grant, kind: z.literal('opportunity'), recordId: z.literal('').default('') })
])

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const organizationId = organizationIdFrom(event)
  await requirePortalAccess(event, { action: 'manage-members', organizationId })
  const input = await readValidatedBody(event, bodySchema.parse)
  return withOrganizationOwner(event, organizationId, async (db, actorId) => {
    const target = await db.query('SELECT user_id FROM portal_membership WHERE organization_id = $1 AND user_id = $2', [organizationId, input.userId])
    if (!target.rowCount) throw createError({ statusCode: 404, statusMessage: 'Member not found' })

    const scope = [organizationId, input.userId, input.agencyId, input.kind, input.recordId, input.subject]
    if (input.role === null) {
      await db.query(
        `DELETE FROM portal_subject_grant WHERE organization_id = $1 AND user_id = $2
         AND agency_id = $3 AND kind = $4 AND record_id = $5 AND subject = $6`,
        scope
      )
    } else {
      await db.query(
        `INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (organization_id, user_id, agency_id, kind, record_id, subject) DO UPDATE SET role = EXCLUDED.role`,
        [...scope, input.role]
      )
    }
    await auditPortalAccess(db, {
      actorId,
      organizationId,
      action: input.role === null ? 'grant.revoke' : `grant.set.${input.role}`,
      targetId: JSON.stringify(scope.slice(1))
    })
    return input
  })
})

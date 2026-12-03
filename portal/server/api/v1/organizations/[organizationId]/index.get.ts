import { createError, defineEventHandler, setHeader } from 'h3'
import type { MembershipRole } from '@gcs-ssc-portal-portail/authorization'
import { requirePortalAccess } from '../../../../auth/access'
import { organizationIdFrom } from '../../../../auth/organizations'
import { getAuthDb } from '../../../../auth/runtime'

export default defineEventHandler(async (event) => {
  const organizationId = organizationIdFrom(event)
  const actor = await requirePortalAccess(event, { action: 'member', organizationId })
  setHeader(event, 'Cache-Control', 'no-store')
  const db = getAuthDb()
  const { rows } = await db.query<{ id: string, name: string, role: MembershipRole }>(
    `SELECT o.id, o.name, m.role FROM portal_organization o JOIN portal_membership m ON m.organization_id = o.id
     WHERE o.id = $1 AND m.user_id = $2`,
    [organizationId, actor.userId]
  )
  const organization = rows[0]
  if (!organization) throw createError({ statusCode: 403, statusMessage: 'Organization access denied' })

  const [members, grants] = await Promise.all([
    db.query(`SELECT u.id, u.name, u.email, m.role FROM portal_membership m JOIN "user" u ON u.id = m.user_id
      WHERE m.organization_id = $1 AND EXISTS (
        SELECT FROM portal_membership WHERE organization_id = $1 AND user_id = $2 AND role = 'owner'
      ) ORDER BY u.name, u.id`, [organizationId, actor.userId]),
    db.query(`SELECT g.user_id AS "userId", g.agency_id AS "agencyId", g.kind, g.record_id AS "recordId", g.subject, g.role
      FROM portal_subject_grant g WHERE g.organization_id = $1 AND (
        g.user_id = $2 OR EXISTS (
          SELECT FROM portal_membership WHERE organization_id = $1 AND user_id = $2 AND role = 'owner'
        )
      ) ORDER BY g.user_id, g.agency_id, g.kind, g.record_id, g.subject`, [organizationId, actor.userId])
  ])
  return { ...organization, members: members.rows, grants: grants.rows }
})

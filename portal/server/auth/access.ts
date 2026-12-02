import { createError } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { portalAccessAllowed, scopeForPortalSubject } from '@gcs-ssc-portal-portail/authorization'
import type { MembershipRole, PortalAccess, PortalGrantScope, PortalRole } from '@gcs-ssc-portal-portail/authorization'
import { requireIdentity } from './request'
import { getAuthDb } from './runtime'

export async function requirePortalAccess(event: H3Event, access: PortalAccess, transaction?: PoolClient) {
  const user = await requireIdentity(event, transaction)
  const identity = { userId: user.id, name: user.name, email: user.email }
  if (access.action === 'identity') return identity

  const db = transaction ?? getAuthDb()
  const { organizationId } = access
  const memberships = await db.query<{ organizationId: string, role: MembershipRole }>(
    'SELECT organization_id AS "organizationId", role FROM portal_membership WHERE organization_id = $1 AND user_id = $2 FOR SHARE',
    [organizationId, user.id]
  )
  const membership = memberships.rows[0]
  if (!membership) throw createError({ statusCode: 403, statusMessage: 'Organization access denied' })

  let grant: (PortalGrantScope & { role: PortalRole }) | undefined
  if ('subject' in access) {
    const scope = scopeForPortalSubject(access.subject)
    const { rows } = await db.query<{ role: PortalRole }>(
      `SELECT role FROM portal_subject_grant WHERE organization_id = $1 AND user_id = $2 AND agency_id = $3
       AND kind = $4 AND record_id = $5 AND subject = $6 FOR SHARE`,
      [organizationId, user.id, scope.agencyId, scope.kind, scope.recordId, scope.subject]
    )
    if (rows[0]) grant = { ...scope, role: rows[0].role }
  }

  if (!portalAccessAllowed(access, membership, grant)) {
    throw createError({ statusCode: 403, statusMessage: 'Organization access denied' })
  }
  return { ...identity, organizationId, membershipRole: membership.role }
}

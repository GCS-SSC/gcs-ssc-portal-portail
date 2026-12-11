import type { MembershipRole, PortalGrantScope, PortalRole } from '../../../shared/auth/portal'
import type { Pool, PoolClient } from 'pg'

type OrganizationMember = { organizationId: string; userId: string }
type SubjectGrantRow = PortalGrantScope & { organizationId: string; role: PortalRole }

export async function readMembership(db: Pool | PoolClient, { organizationId, userId }: OrganizationMember) {
  const { rows } = await db.query<{ organizationId: string; role: MembershipRole }>(
    'SELECT organization_id AS "organizationId", role FROM portal_membership WHERE organization_id = $1 AND user_id = $2 FOR SHARE',
    [organizationId, userId],
  )
  return rows[0]
}

export async function readSubjectGrant(db: Pool | PoolClient, target: OrganizationMember & PortalGrantScope) {
  const { organizationId, userId, agencyId, kind, recordId, subject } = target
  const { rows } = await db.query<SubjectGrantRow>(
    `SELECT organization_id AS "organizationId", agency_id AS "agencyId", kind, record_id AS "recordId", subject, role
     FROM portal_subject_grant WHERE organization_id = $1 AND user_id = $2 AND agency_id = $3
     AND kind = $4 AND record_id = $5 AND subject = $6 FOR SHARE`,
    [organizationId, userId, agencyId, kind, recordId, subject],
  )
  return rows[0]
}

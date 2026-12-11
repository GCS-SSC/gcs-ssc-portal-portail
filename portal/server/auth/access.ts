import { throwApiError } from '@gcs-ssc-portal-portail/api-errors/h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { createAuthorizationService } from 'gcs-common-authorization'
import type { AuthorizationPolicy, GrantFact, PolicyGrant, PolicyRule, PolicyScope } from 'gcs-common-authorization'
import { portalActions, scopeForPortalSubject } from 'gcs-common-authorization/portal'
import type { MembershipRole, PortalAccess, PortalGrantScope, PortalRole } from 'gcs-common-authorization/portal'
import { requireIdentity } from './request'
import { getAuthDb } from './runtime'

type PortalPrincipal = { userId: string; name: string; email: string }
type PortalActor = PortalPrincipal & { organizationId?: string; membershipRole?: MembershipRole; subjectRole?: PortalRole }
type PortalRequest = { kind: PortalAccess['action']; target: PortalAccess }
type SubjectGrantRow = PortalGrantScope & { organizationId: string; role: PortalRole }
type SubjectFact = Omit<GrantFact, 'grants'> & { grants: readonly (PolicyGrant & { role: PortalRole })[] }
type PortalFacts = { member: boolean; owner: boolean; subjectGrant: SubjectFact }

const subjectRule = {
  kind: 'all',
  rules: [{ kind: 'fact', key: 'member' }, { kind: 'grant', key: 'subjectGrant', match: 'all' }],
} satisfies PolicyRule<PortalFacts>

function grantScope(organizationId: string, { agencyId, kind, recordId }: PortalGrantScope): PolicyScope {
  return { type: 'exact', keys: [organizationId, agencyId, kind, recordId] }
}

const policy: AuthorizationPolicy<H3Event, PortalRequest, PoolClient, PortalPrincipal, PortalFacts, PortalActor> = {
  rules: {
    identity: { kind: 'authenticated' },
    member: { kind: 'fact', key: 'member' },
    'manage-members': { kind: 'fact', key: 'owner' },
    view: subjectRule,
    edit: subjectRule,
    submit: subjectRule,
  },
  async loadPrincipal({ event, source }) {
    const user = await requireIdentity(event, source.kind === 'transaction' ? source.transaction : undefined)
    return { userId: user.id, name: user.name, email: user.email }
  },
  async loadFacts({ access: { target }, source, principal }) {
    if (target.action === 'identity') return {}

    const db = source.kind === 'transaction' ? source.transaction : getAuthDb()
    const { organizationId } = target
    const { rows: [membership] } = await db.query<{ organizationId: string; role: MembershipRole }>(
      'SELECT organization_id AS "organizationId", role FROM portal_membership WHERE organization_id = $1 AND user_id = $2 FOR SHARE',
      [organizationId, principal.userId],
    )
    const member = membership?.organizationId === organizationId
    const owner = member && membership?.role === 'owner'
    if (!member || !('subject' in target)) return { member, owner }

    const scope = scopeForPortalSubject(target.subject)
    const { rows: [grant] } = await db.query<SubjectGrantRow>(
      `SELECT organization_id AS "organizationId", agency_id AS "agencyId", kind, record_id AS "recordId", subject, role
       FROM portal_subject_grant WHERE organization_id = $1 AND user_id = $2 AND agency_id = $3
       AND kind = $4 AND record_id = $5 AND subject = $6 FOR SHARE`,
      [organizationId, principal.userId, scope.agencyId, scope.kind, scope.recordId, scope.subject],
    )
    return {
      member,
      owner,
      subjectGrant: {
        grants: grant ? [{
          subject: grant.subject, actions: portalActions[grant.role], scope: grantScope(grant.organizationId, grant), role: grant.role,
        }] : [],
        subject: scope.subject,
        action: target.action,
        scopes: [grantScope(organizationId, scope)],
      },
    }
  },
  deny() {
    throwApiError(403, 'Organization access denied')
  },
  resolveAuthorized({ access: { target }, principal, facts }) {
    if (target.action === 'identity') return principal
    return {
      ...principal,
      organizationId: target.organizationId,
      membershipRole: facts.owner ? 'owner' : 'member',
      subjectRole: facts.subjectGrant?.grants[0]?.role,
    }
  },
}

const authorization = createAuthorizationService(policy)

export function requirePortalAccess(event: H3Event, access: PortalAccess, transaction?: PoolClient) {
  const request = { event, access: { kind: access.action, target: access } }
  return transaction
    ? authorization.authorizeFresh({ ...request, transaction })
    : authorization.authorize(request)
}

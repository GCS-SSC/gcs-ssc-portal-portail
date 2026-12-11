import { throwApiError } from '@gcs-ssc-portal-portail/api-errors/h3'
import { attributeTransaction, auditActor } from '@gcs-ssc-portal-portail/audit'
import { createHash } from 'node:crypto'
import { getHeader } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { createAuthorizationService } from 'gcs-common-authorization'
import type { AuthorizationPolicy, GrantFact, PolicyRule, PolicyScope } from 'gcs-common-authorization'
import { adminActions } from 'gcs-common-authorization/portal'
import type { AdminAccess, AdminRole, IntegrationOperation } from 'gcs-common-authorization/portal'
import type { AgencySource } from './agencies'
import { requireIdentity } from './request'
import { getAuthDb } from './runtime'

type AdminPrincipal = { userId: string; isRoot: boolean }
type AdminFacts = { root: boolean; agencyGrant: GrantFact }
type AdminActor = AdminPrincipal & { agencySource?: AgencySource }
type AdminRequest = { kind: AdminAccess['action']; target: AdminAccess }

const agencyRule = {
  kind: 'any',
  rules: [{ kind: 'fact', key: 'root' }, { kind: 'grant', key: 'agencyGrant', match: 'all' }],
} satisfies PolicyRule<AdminFacts>

const adminPolicy: AuthorizationPolicy<H3Event, AdminRequest, PoolClient, AdminPrincipal, AdminFacts, AdminActor> = {
  rules: {
    identity: { kind: 'authenticated' },
    'manage-access': { kind: 'fact', key: 'root' },
    'read-audit': { kind: 'fact', key: 'root' },
    read: agencyRule,
    write: agencyRule,
  },
  async loadPrincipal({ event, source }) {
    const transaction = source.kind === 'transaction' ? source.transaction : undefined
    const user = await requireIdentity(event, transaction)
    const db = transaction ?? getAuthDb()
    const root = await db.query('SELECT user_id FROM admin_root WHERE user_id = $1', [user.id])
    return { userId: user.id, isRoot: Boolean(root.rowCount) }
  },
  async loadFacts({ access: { target }, source, principal }) {
    if (principal.isRoot || !('agencyId' in target)) return { root: principal.isRoot }

    const db = source.kind === 'transaction' ? source.transaction : getAuthDb()
    const { rows: [grant] } = await db.query<{ agencyId: string; role: AdminRole }>(
      'SELECT agency_id AS "agencyId", role FROM admin_agency_grant WHERE user_id = $1 AND agency_id = $2 FOR SHARE',
      [principal.userId, target.agencyId],
    )
    return {
      root: principal.isRoot,
      agencyGrant: {
        grants: grant ? [{
          subject: 'agency', actions: adminActions[grant.role], scope: { type: 'agency', agencyId: grant.agencyId },
        }] : [],
        subject: 'agency',
        action: target.action,
        scopes: [{ type: 'agency', agencyId: target.agencyId }],
      },
    }
  },
  deny() {
    throwApiError(403, 'Admin access denied')
  },
  async resolveAuthorized({ access: { target }, source, principal }) {
    if (!('agencyId' in target)) return principal
    const db = source.kind === 'transaction' ? source.transaction : getAuthDb()
    const agency = await db.query<{ source: AgencySource }>('SELECT source FROM admin_agency WHERE id = $1', [target.agencyId])
    if (!agency.rows[0]) throwApiError(404, 'Agency not found')
    return { ...principal, agencySource: agency.rows[0].source }
  },
}

const adminAuthorization = createAuthorizationService(adminPolicy)

export function requireAdminAccess(event: H3Event, access: AdminAccess, transaction?: PoolClient) {
  const request = { event, access: { kind: access.action, target: access } }
  return transaction
    ? adminAuthorization.authorizeFresh({ ...request, transaction })
    : adminAuthorization.authorize(request)
}

export function integrationTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

type IntegrationActor = { keyId: string; agencyId: string; connectionId: string }
type IntegrationPrincipal = IntegrationActor & { operations: IntegrationOperation[] }
type IntegrationFacts = { operationGrant: GrantFact }
type IntegrationAccess = { kind: IntegrationOperation }

const integrationRule = { kind: 'grant', key: 'operationGrant', match: 'all' } satisfies PolicyRule<IntegrationFacts>

const integrationPolicy: AuthorizationPolicy<
  H3Event, IntegrationAccess, PoolClient, IntegrationPrincipal, IntegrationFacts, IntegrationActor
> = {
  rules: {
    'context:write': integrationRule,
    'submissions:read': integrationRule,
    'submissions:ack': integrationRule,
  },
  async loadPrincipal({ event, source }) {
    const authorization = getHeader(event, 'authorization')
    const token = /^Bearer (gcs_[A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1]
    if (!token) throwApiError(401, 'Integration key required')
    const db = source.kind === 'transaction' ? source.transaction : getAuthDb()

    const { rows: [key] } = await db.query<IntegrationPrincipal>(
      `SELECT id AS "keyId", agency_id AS "agencyId", connection_id AS "connectionId", operations
       FROM agency_integration_key WHERE token_hash = $1 AND revoked_at IS NULL FOR SHARE`,
      [integrationTokenHash(token)],
    )
    if (!key) throwApiError(401, 'Invalid integration key')
    return key
  },
  loadFacts({ access, principal }) {
    const scope: PolicyScope = { type: 'exact', keys: [principal.agencyId, principal.connectionId] }
    return {
      operationGrant: {
        grants: [{ subject: 'integration', actions: principal.operations, scope }],
        subject: 'integration',
        action: access.kind,
        scopes: [scope],
      },
    }
  },
  deny() {
    throwApiError(403, 'Integration operation denied')
  },
  async resolveAuthorized({ event, source, principal: { keyId, agencyId, connectionId } }) {
    const actorId = 'integration:' + keyId
    auditActor(event, actorId)
    if (source.kind === 'transaction') await attributeTransaction(source.transaction, event, actorId)
    return { keyId, agencyId, connectionId }
  },
}

const integrationAuthorization = createAuthorizationService(integrationPolicy)

export function requireIntegrationAccess(event: H3Event, operation: IntegrationOperation, transaction?: PoolClient) {
  const request = { event, access: { kind: operation } }
  return transaction
    ? integrationAuthorization.authorizeFresh({ ...request, transaction })
    : integrationAuthorization.authorize(request)
}

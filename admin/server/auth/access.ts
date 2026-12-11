import { throwApiError } from '@gcs-ssc-portal-portail/api-errors/h3'
import { attributeTransaction, auditActor } from '@gcs-ssc-portal-portail/audit'
import { createHash } from 'node:crypto'
import { getHeader } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { createAuthorizationService } from 'gcs-common-authorization'
import type { AuthorizationPolicy, GrantFact, PolicyRule, PolicyScope } from 'gcs-common-authorization'
import { adminActions } from '../../../shared/auth/admin'
import type { AdminAccess, IntegrationOperation } from '../../../shared/auth/admin'
import type { AgencySource } from './agencies'
import { readActiveIntegrationKey, readAdminRoot, readAgencyGrant, readAgencySource } from './facts'
import type { ActiveIntegrationKey } from './facts'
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
    return { userId: user.id, isRoot: await readAdminRoot(transaction ?? getAuthDb(), user.id) }
  },
  async loadFacts({ access: { target }, source, principal }) {
    if (principal.isRoot || !('agencyId' in target)) return { root: principal.isRoot }

    const db = source.kind === 'transaction' ? source.transaction : getAuthDb()
    const grant = await readAgencyGrant(db, { userId: principal.userId, agencyId: target.agencyId })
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
    const agencySource = await readAgencySource(db, target.agencyId)
    if (agencySource === undefined) throwApiError(404, 'Agency not found')
    return { ...principal, agencySource }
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

type IntegrationActor = Omit<ActiveIntegrationKey, 'operations'>
type IntegrationFacts = { operationGrant: GrantFact }
type IntegrationAccess = { kind: IntegrationOperation }

const integrationRule = { kind: 'grant', key: 'operationGrant', match: 'all' } satisfies PolicyRule<IntegrationFacts>

const integrationPolicy: AuthorizationPolicy<
  H3Event, IntegrationAccess, PoolClient, ActiveIntegrationKey, IntegrationFacts, IntegrationActor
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

    const key = await readActiveIntegrationKey(db, integrationTokenHash(token))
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

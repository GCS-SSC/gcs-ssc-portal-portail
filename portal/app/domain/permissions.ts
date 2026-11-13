import type { BundleContext, DemoState, Level } from './models'

export interface AccessContext { organizationId: string; personId: string; subjectId: string; context: BundleContext }
export type BusinessAction = 'read' | 'create' | 'edit' | 'delete' | 'respond' | 'submit' | 'send-response' | 'withdraw'
const ranks: Record<Level, number> = { viewer: 1, contributor: 2, manager: 3 }
export function levelFor(state: DemoState, access: AccessContext): Level | null {
  if (!state.memberships.some(m => m.organizationId === access.organizationId && m.personId === access.personId)) return null
  const context = access.context
  if (context.kind === 'agreement' && !state.agreements.some(a => a.id === context.agreementId && a.organizationId === access.organizationId && a.subjectIds.includes(access.subjectId))) return null
  if (context.kind === 'application' && !state.opportunities.some(o => o.id === context.opportunityId && o.subjectId === access.subjectId)) return null
  let result: Level | null = null
  for (const grant of state.grants) {
    if (grant.organizationId !== access.organizationId || grant.personId !== access.personId || grant.subjectId !== access.subjectId) continue
    if (context.kind === 'application' ? grant.scope.kind !== 'application' : grant.scope.kind !== 'agreement' || grant.scope.agreementId !== context.agreementId) continue
    if (result === null || ranks[grant.level] > ranks[result]) result = grant.level
  }
  return result
}
export function can(state: DemoState, access: AccessContext, action: BusinessAction): boolean {
  const level = levelFor(state, access)
  if (!level) return false
  const required = action === 'read' ? 1 : ['submit', 'send-response', 'withdraw'].includes(action) ? 3 : 2
  return ranks[level] >= required
}
export function canManageOrganization(state: DemoState, organizationId: string, personId: string): boolean {
  return state.memberships.some(m => m.organizationId === organizationId && m.personId === personId && (m.role === 'owner' || m.role === 'admin'))
}
export function visibleAgreements(state: DemoState, organizationId: string, personId: string) {
  return state.agreements.filter(a => a.organizationId === organizationId && a.subjectIds.some(subjectId => can(state, { organizationId, personId, subjectId, context: { kind: 'agreement', agreementId: a.id } }, 'read')))
}

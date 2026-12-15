import { routeRecordId } from 'portal-portail-record-ids'
import { agencyRole } from './production'
import type { AgencyEntry, StaffAccess } from './production'

export function delegationPath(view: 'accounts' | 'roles', agencyId?: string) {
  const query = new URLSearchParams({ view })
  if (agencyId) query.set('agency', routeRecordId('agency', agencyId))
  return '/access?' + query
}

export function hasAccountDraft(draft: { name: string; email: string; password: string }) {
  return draft.name !== '' || draft.email !== '' || draft.password !== ''
}

export function agencyGrants(access: StaffAccess, agencyId: string) {
  const roles = new Map(access.grants.filter(grant => grant.agencyId === agencyId).map(grant => [grant.userId, grant.role]))
  return access.accounts.flatMap(account => {
    const role = roles.get(account.id)
    return role && !account.isRoot ? [{ ...account, role }] : []
  })
}

export function refreshedGrant(access: StaffAccess, { userId, agencyId }: { userId: string; agencyId: string }) {
  if (!access.accounts.some(account => account.id === userId && !account.isRoot)) return { userId: '', role: '' }
  const grant = access.grants.find(item => item.userId === userId && item.agencyId === agencyId)
  return { userId, role: grant?.role ?? '' }
}

export function grantCommand(
  { access, agencyIds }: { access: StaffAccess; agencyIds: string[] },
  { agencyId, userId, role }: { agencyId: string; userId: string; role: string },
) {
  if (!agencyIds.includes(agencyId) || !access.accounts.some(account => account.id === userId && !account.isRoot)) return
  if (role === 'remove') {
    if (!access.grants.some(grant => grant.agencyId === agencyId && grant.userId === userId)) return
    return { agencyId, userId, role: null }
  }
  const parsed = agencyRole.safeParse(role)
  if (parsed.success) return { agencyId, userId, role: parsed.data }
}

export function canWriteAgency({ agency, isRoot, unverified }: {
  agency: Pick<AgencyEntry, 'id' | 'role'> | undefined; isRoot: boolean; unverified: string[]
}) {
  if (!agency || unverified.includes(agency.id)) return false
  return isRoot || agency.role === 'administrator' || agency.role === 'editor'
}

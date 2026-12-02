import { agreements } from '~/fixtures/agreements'

export const permissionSubjects = ['agreement', 'claim', 'forecast'] as const
export const permissionLevels = ['none', 'viewer', 'contributor', 'manager'] as const

type PermissionSubject = typeof permissionSubjects[number]
export type PermissionLevel = typeof permissionLevels[number]
type SubjectPermissions = Record<PermissionSubject, PermissionLevel>

const noPermissions: SubjectPermissions = { agreement: 'none', claim: 'none', forecast: 'none' }

const samplePermissions: Record<string, SubjectPermissions> = {
  '601': { agreement: 'manager', claim: 'manager', forecast: 'manager' },
  '602': { agreement: 'viewer', claim: 'contributor', forecast: 'manager' },
  '603': { agreement: 'viewer', claim: 'viewer', forecast: 'viewer' },
  '604': { agreement: 'viewer', claim: 'manager', forecast: 'none' },
  '605': { agreement: 'none', claim: 'none', forecast: 'contributor' }
}

export function usePortalPeoplePreview() {
  const { person, selectedId } = usePortalDemo()
  const overrides = useState<Record<string, Record<string, SubjectPermissions>>>('portal-preview-permissions', () => ({}))
  const ownerId = useState('portal-preview-owner', () => '601')
  const invited = useState<{ id: string; name: string; accepted: boolean }[]>('portal-preview-invitations', () => [])
  const members = computed(() => [...demoPeople, ...invited.value.filter(item => item.accepted).map(({ id, name }) => ({ id, name }))])
  const invitations = computed(() => invited.value.filter(item => !item.accepted))
  const canManage = computed(() => person.value.id === ownerId.value)

  function invite(name: string) {
    const trimmed = name.trim()
    if (!canManage.value || !trimmed || trimmed.length > 100) return false
    invited.value = [...invited.value, { id: `person-invite-${invited.value.length + 1}`, name: trimmed, accepted: false }]
    return true
  }

  function acceptInvitation(id: string) {
    const invitation = invitations.value.find(item => item.id === id)
    if (!canManage.value || !invitation) return false
    invited.value = invited.value.map(item => item.id === id ? { ...item, accepted: true } : item)
    person.value = { id, name: invitation.name }
    selectedId.value = id
    return true
  }

  function transferOwnership(id: string) {
    if (!canManage.value || id === ownerId.value || !members.value.some(member => member.id === id)) return false
    ownerId.value = id
    return true
  }

  function permissionsFor(agreementId: string, personId: string): SubjectPermissions {
    const fixture = agreementId === '101' || personId === '601'
      ? samplePermissions[personId]
      : noPermissions
    return { ...(overrides.value[agreementId]?.[personId] ?? fixture ?? noPermissions) }
  }

  function savePermissions(agreementId: string, personId: string, permissions: SubjectPermissions) {
    if (!canManage.value || !members.value.some(member => member.id === personId) ||
      !agreements.some(agreement => agreement.id === agreementId)) return false
    overrides.value = {
      ...overrides.value,
      [agreementId]: { ...overrides.value[agreementId], [personId]: { ...permissions } }
    }
    return true
  }

  function resetPermissions() {
    overrides.value = {}
    ownerId.value = '601'
    invited.value = []
  }

  return { canManage, ownerId: readonly(ownerId), members, invitations, invite, acceptInvitation, transferOwnership, permissionsFor, savePermissions, resetPermissions }
}

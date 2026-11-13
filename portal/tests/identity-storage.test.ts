import { describe, expect, test } from 'bun:test'
import { createSeedState, demoLoginAlias, demoStateSchema, readDemoState, STORAGE_KEY } from '../app/domain'
import { createPortalStore } from '../app/state/portal'

function identities(state: { people: readonly unknown[]; invitations: readonly unknown[] }) {
  return JSON.stringify({ people: state.people, invitations: state.invitations })
}

function session(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  const reload = () => {
    const store = createPortalStore(() => storage)
    store.initialize()
    return store
  }
  return { values, reload }
}

describe('address-free demo identities', () => {
  test('seed identities store only names and IDs; aliases are derived', () => {
    const seed = createSeedState()
    expect(demoStateSchema.safeParse(seed).success).toBe(true)
    expect(identities(seed)).not.toContain('@')
    expect(identities(seed)).not.toContain('email')
    expect(demoLoginAlias('person-alex')).toBe('alex@example.test')
    expect(demoLoginAlias('person-100')).toBe('demo-100@example.test')
  })

  test('registration survives reload and its generated alias is never serialized', () => {
    const { values, reload } = session()
    const store = reload()
    const person = store.register({ name: 'Fictional Newcomer' })
    if (!person) throw new Error('Registration failed')
    const alias = demoLoginAlias(person.id)
    expect(values.get(STORAGE_KEY)).not.toContain(alias)
    expect(identities(store.state.value)).not.toContain('@')
    const restored = reload()
    restored.signOut()
    const selected = restored.state.value.people.find(option => demoLoginAlias(option.id) === alias)
    if (!selected) throw new Error('Reloaded demo alias was not selectable')
    expect(restored.signIn(selected.id)).toBe(true)
    expect(restored.person.value?.name).toBe('Fictional Newcomer')
    expect(values.get(STORAGE_KEY)).not.toContain(alias)
  })

  test('a local invitation binds its recipient ID across reload without an address', () => {
    const { values, reload } = session()
    const store = reload()
    store.signIn('person-alex')
    const invitation = store.invite({ name: 'Fictional Guest', role: 'member' })
    if (!invitation) throw new Error('Invitation failed')
    const alias = demoLoginAlias(invitation.personId)
    expect(values.get(STORAGE_KEY)).not.toContain(alias)
    expect(identities(store.state.value)).not.toContain('@')
    const restored = reload()
    expect(restored.acceptInvitation(invitation.id)).toBe(true)
    expect(restored.person.value?.id).toBe(invitation.personId)
    expect(restored.membership.value?.role).toBe('member')
    expect(restored.agreements.value).toEqual([])
    expect(restored.acceptInvitation(invitation.id)).toBe(false)
    expect(restored.error.value).toBe('invitation-already-used')
    restored.signIn('person-alex')
    expect(restored.setGrant({ personId: invitation.personId, subjectId: 'application', scope: { kind: 'application' }, level: 'contributor' })).toBe(true)
    const next = reload()
    next.signIn(invitation.personId)
    expect(next.createDraft({ templateId: 'template-application', context: { kind: 'application', opportunityId: 'opportunity-inclusive' } })?.status).toBe('draft')
    expect(identities(next.state.value)).not.toContain('@')
  })

  test('existing recipient selection rejects duplicate invitations and wrong IDs', () => {
    const { reload } = session()
    const store = reload()
    store.signIn('person-alex')
    const invite = store.invite({ name: '', personId: 'person-river', role: 'member' })
    expect(invite).toBeNull()
    expect(store.error.value).toBe('invitation-exists')
    expect(store.invite({ name: 'Unknown', personId: 'person-missing', role: 'member' })).toBeNull()
    expect(store.error.value).toBe('person-not-found')
    expect(store.invite({ name: '', personId: 'person-sam', role: 'member' })).toBeNull()
    expect(store.error.value).toBe('already-member')
  })

  test('identity input cannot conceal an email address in a name or stored field', () => {
    const { values, reload } = session()
    const store = reload()
    const entered = 'entered@sample.invalid'
    expect(store.register({ name: entered })).toBeNull()
    store.signIn('person-alex')
    expect(store.invite({ name: entered, role: 'member' })).toBeNull()
    expect(values.get(STORAGE_KEY)).not.toContain(entered)
    const seed = createSeedState()
    expect(readDemoState(JSON.stringify({ ...seed, people: [...seed.people, { id: 'person-extra', name: 'Extra', email: entered }] })).kind).toBe('corrupt')
  })

  test('valid previous identities migrate immediately without changing business history', () => {
    const seed = createSeedState()
    const legacy = JSON.stringify({ ...seed, version: 1, people: seed.people.filter(person => person.id !== 'person-river').map(person => ({ ...person, email: `${person.id}@sample.invalid` })), invitations: [{ ...seed.invitations[0], personId: null, email: 'unregistered@sample.invalid' }] })
    const { values, reload } = session({ [STORAGE_KEY]: legacy, unrelated: 'keep' })
    const store = reload()
    expect(store.storageStatus.value).toBe('ready')
    expect(identities(store.state.value)).not.toContain('@')
    expect(values.get(STORAGE_KEY)).not.toContain('@sample.invalid')
    expect(store.state.value.bundles).toEqual(seed.bundles)
    expect(store.state.value.organizations).toEqual(seed.organizations)
    expect(store.state.value.grants).toEqual(seed.grants)
    expect(values.get('unrelated')).toBe('keep')
    expect([...values.keys()]).toEqual([STORAGE_KEY, 'unrelated'])
    expect(reload().state.value.version).toBe(2)
    const invitation = store.state.value.invitations[0]
    if (!invitation) throw new Error('Migrated invitation missing')
    expect(store.acceptInvitation(invitation.id)).toBe(true)
    expect(store.person.value?.name).toBe('River Campbell')
  })

  test('legacy invitations match existing recipients by ID after address removal', () => {
    const seed = createSeedState()
    const legacy = { ...seed, version: 1, people: seed.people.map(person => ({ ...person, email: `${person.id}@sample.invalid` })), invitations: [{ ...seed.invitations[0], personId: null, email: 'PERSON-RIVER@sample.invalid' }] }
    const restored = readDemoState(JSON.stringify(legacy))
    expect(restored.kind).toBe('migrated')
    expect(restored.state.people).toEqual(seed.people)
    expect(restored.state.invitations[0]?.personId).toBe('person-river')
    expect(restored.state.bundles).toEqual(seed.bundles)
  })

  test('a blocked migration warns truthfully until old saved data can be replaced', () => {
    const seed = createSeedState()
    const legacy = JSON.stringify({ ...seed, version: 1, people: seed.people.map(person => ({ ...person, email: `${person.id}@sample.invalid` })), invitations: seed.invitations.map(invitation => ({ ...invitation, email: 'person-river@sample.invalid' })) })
    let saved = legacy
    let blocked = true
    const store = createPortalStore(() => ({ getItem: () => saved, setItem: (_key, value) => { if (blocked) throw new Error('Denied'); saved = value } }))
    store.initialize()
    expect(store.storageStatus.value).toBe('unavailable')
    expect(store.storageMessage.value).toBe('identity-migration-unavailable')
    expect(saved).toBe(legacy)
    store.setLocale('fr')
    expect(store.storageMessage.value).toBe('identity-migration-unavailable')
    expect(identities(store.state.value)).not.toContain('@')
    blocked = false
    store.resetDemo()
    expect(store.storageStatus.value).toBe('ready')
    expect(store.storageMessage.value).toBe('')
    expect(saved).not.toContain('@sample.invalid')
  })
})

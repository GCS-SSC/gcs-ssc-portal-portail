import { computed, readonly, ref } from 'vue'
import { ZodError } from 'zod'
import { bundleSchema, demoStateSchema, personSchema, organizationSchema } from '../domain/models'
import type { Bundle, BundleContext, DemoState, Grant, Invitation, Locale, Membership, Organization, Person } from '../domain/models'
import { createSeedState } from '../domain/fixtures'
import { can as permitted, canManageOrganization, levelFor as permissionLevel, visibleAgreements } from '../domain/permissions'
import { createBundle, deleteDraft as removeDraft, sendResponse as sendBundleResponse, submitBundle, withdrawBundle } from '../domain/lifecycle'
import { loadDemoState, saveDemoState } from '../domain/persistence'

export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>
type OrganizationFields = Omit<Organization, 'id'>
type AccessContext = { subjectId: string; context: BundleContext }
type PermissionAction = Parameters<typeof permitted>[2]

export function createPortalStore(storage: () => DemoStorage | null = () => typeof window === 'undefined' ? null : window.localStorage) {
  const state = ref<DemoState>(createSeedState())
  const ready = ref(false)
  const storageStatus = ref<'ready' | 'corrupt' | 'unavailable'>('ready')
  const storageMessage = ref('')
  const error = ref('')
  const notice = ref('')
  const person = computed(() => state.value.people.find(item => item.id === state.value.activePersonId))
  const organization = computed(() => state.value.organizations.find(item => item.id === state.value.activeOrganizationId))
  const membership = computed(() => state.value.memberships.find(item => item.personId === person.value?.id && item.organizationId === organization.value?.id))
  const organizations = computed(() => state.value.organizations.filter(item => state.value.memberships.some(member => member.organizationId === item.id && member.personId === person.value?.id)))
  const scope = ({ subjectId, context }: AccessContext) => ({ subjectId, context, organizationId: organization.value?.id ?? '', personId: person.value?.id ?? '' })
  const can = (context: AccessContext, action: PermissionAction) => permitted(state.value, scope(context), action)
  const levelFor = (context: AccessContext) => permissionLevel(state.value, scope(context))
  const canManage = computed(() => canManageOrganization(state.value, organization.value?.id ?? '', person.value?.id ?? ''))
  const agreements = computed(() => visibleAgreements(state.value, organization.value?.id ?? '', person.value?.id ?? ''))
  const bundles = computed(() => state.value.bundles.filter(bundle => bundle.organizationId === organization.value?.id && can(bundle, 'read')))
  const opportunities = computed(() => state.value.opportunities)

  function clearFeedback() { error.value = ''; notice.value = '' }
  function persist() {
    if (storageStatus.value === 'corrupt') return
    const migrationBlocked = storageMessage.value === 'identity-migration-unavailable'
    try {
      const target = storage()
      if (!target) throw new Error('storage-unavailable')
      const result = saveDemoState(target, state.value)
      storageStatus.value = result.ok ? 'ready' : 'unavailable'
      storageMessage.value = result.ok ? '' : migrationBlocked ? 'identity-migration-unavailable' : result.message
    } catch {
      storageStatus.value = 'unavailable'
      storageMessage.value = migrationBlocked ? 'identity-migration-unavailable' : 'storage-unavailable'
    }
  }
  function initialize() {
    if (ready.value) return
    try {
      const target = storage()
      if (!target) throw new Error('storage-unavailable')
      const result = loadDemoState(target)
      state.value = result.state
      storageStatus.value = result.kind === 'corrupt' || result.kind === 'unavailable' ? result.kind : 'ready'
      storageMessage.value = 'message' in result ? result.message : ''
    } catch {
      storageStatus.value = 'unavailable'
      storageMessage.value = 'storage-unavailable'
    }
    ready.value = true
  }
  function resetDemo() {
    state.value = createSeedState()
    storageStatus.value = 'ready'
    clearFeedback()
    persist()
    notice.value = 'demo-reset'
  }
  function mutate<T>(action: (draft: DemoState) => T, success = 'saved'): T | null {
    clearFeedback()
    try {
      const draft = demoStateSchema.parse(state.value)
      const result = action(draft)
      state.value = demoStateSchema.parse(draft)
      persist()
      notice.value = success
      return result
    } catch (cause) {
      error.value = cause instanceof ZodError ? 'validation' : cause instanceof Error && 'code' in cause && typeof cause.code === 'string' ? cause.code : cause instanceof Error ? cause.message : 'action-failed'
      return null
    }
  }
  const ensure = (condition: boolean, code: string) => { if (!condition) throw new Error(code) }
  const actorId = () => { const id = person.value?.id; if (!id) throw new Error('sign-in-required'); return id }
  const organizationId = () => { const id = organization.value?.id; if (!id) throw new Error('organization-required'); return id }
  const nextId = (draft: DemoState, prefix: string) => `${prefix}-${draft.nextId++}`
  const requireManager = () => ensure(canManage.value, 'organization-permission-required')
  const getBundle = (id: string) => bundles.value.find(bundle => bundle.id === id)
  const getAgreement = (id: string) => agreements.value.find(agreement => agreement.id === id)
  const getOpportunity = (id: string) => opportunities.value.find(opportunity => opportunity.id === id)

  function signIn(personId: string) {
    return mutate(draft => {
      ensure(draft.people.some(item => item.id === personId), 'person-not-found')
      draft.activePersonId = personId
      draft.activeOrganizationId = draft.memberships.find(item => item.personId === personId)?.organizationId ?? null
      return true
    }, 'signed-in') === true
  }
  function signOut() { mutate(draft => { draft.activePersonId = null; draft.activeOrganizationId = null; return true }, 'signed-out') }
  function register(input: { name: string }) {
    return mutate(draft => {
      const fields = personSchema.omit({ id: true }).parse(input)
      const registered: Person = { id: nextId(draft, 'person'), ...fields }
      draft.people.push(registered)
      draft.activePersonId = registered.id
      draft.activeOrganizationId = null
      return registered
    }, 'registered')
  }
  function switchOrganization(id: string) {
    return mutate(draft => {
      ensure(draft.memberships.some(item => item.personId === actorId() && item.organizationId === id), 'organization-permission-required')
      draft.activeOrganizationId = id
      return true
    }, 'organization-switched') === true
  }
  function setLocale(locale: Locale) { mutate(draft => { draft.locale = locale; return true }, '') }
  function createOrganization(input: OrganizationFields) {
    return mutate(draft => {
      const fields = organizationSchema.omit({ id: true }).parse(input)
      ensure(fields.name.en.trim().length > 0 && fields.name.fr.trim().length > 0, 'organization-name-required')
      const created: Organization = { id: nextId(draft, 'org'), ...fields }
      draft.organizations.push(created)
      draft.memberships.push({ id: nextId(draft, 'membership'), organizationId: created.id, personId: actorId(), role: 'owner' })
      draft.activeOrganizationId = created.id
      return created
    }, 'organization-created')
  }
  function updateOrganization(input: OrganizationFields) {
    return mutate(draft => {
      requireManager()
      const existing = draft.organizations.find(item => item.id === organizationId())
      ensure(!!existing, 'organization-not-found')
      const fields = organizationSchema.omit({ id: true }).parse(input)
      ensure(fields.name.en.trim().length > 0 && fields.name.fr.trim().length > 0, 'organization-name-required')
      if (existing) Object.assign(existing, fields)
      return true
    }) === true
  }
  function invite(input: { name: string; role: 'admin' | 'member'; personId?: string }) {
    return mutate(draft => {
      requireManager()
      const orgId = organizationId()
      let recipient = input.personId ? draft.people.find(item => item.id === input.personId) : undefined
      if (input.personId) ensure(!!recipient, 'person-not-found')
      if (!recipient) {
        const fields = personSchema.omit({ id: true }).parse({ name: input.name })
        recipient = { id: nextId(draft, 'person'), ...fields }
        draft.people.push(recipient)
      }
      ensure(!draft.invitations.some(item => item.organizationId === orgId && item.personId === recipient.id && item.status === 'pending'), 'invitation-exists')
      ensure(!draft.memberships.some(member => member.organizationId === orgId && member.personId === recipient.id), 'already-member')
      const invitation: Invitation = { id: nextId(draft, 'invitation'), organizationId: orgId, name: recipient.name, role: input.role, status: 'pending', personId: recipient.id }
      draft.invitations.push(invitation)
      return invitation
    }, 'invitation-created')
  }
  function acceptInvitation(id: string) {
    return mutate(draft => {
      const invitation = draft.invitations.find(item => item.id === id)
      if (!invitation) throw new Error('invitation-not-found')
      ensure(invitation.status === 'pending', 'invitation-already-used')
      const invited = draft.people.find(item => item.id === invitation.personId)
      if (!invited) throw new Error('person-not-found')
      if (!draft.memberships.some(item => item.organizationId === invitation.organizationId && item.personId === invited.id)) draft.memberships.push({ id: nextId(draft, 'membership'), personId: invited.id, organizationId: invitation.organizationId, role: invitation.role })
      invitation.status = 'accepted'; invitation.personId = invited.id
      draft.activePersonId = invited.id; draft.activeOrganizationId = invitation.organizationId
      return true
    }, 'invitation-accepted') === true
  }
  function requireRemainingOwner(draft: DemoState, member: Membership) {
    ensure(member.role !== 'owner' || draft.memberships.some(item => item.id !== member.id && item.organizationId === member.organizationId && item.role === 'owner'), 'last-owner')
  }
  function updateMembership(input: { membershipId: string; role: Membership['role'] }) {
    return mutate(draft => {
      requireManager()
      const member = draft.memberships.find(item => item.id === input.membershipId && item.organizationId === organizationId())
      if (!member) throw new Error('membership-not-found')
      if (input.role !== 'owner') requireRemainingOwner(draft, member)
      member.role = input.role
      return true
    }) === true
  }
  function removeMembership(id: string) {
    return mutate(draft => {
      requireManager()
      const member = draft.memberships.find(item => item.id === id && item.organizationId === organizationId())
      if (!member) throw new Error('membership-not-found')
      requireRemainingOwner(draft, member)
      draft.memberships = draft.memberships.filter(item => item.id !== id)
      draft.grants = draft.grants.filter(item => item.organizationId !== member.organizationId || item.personId !== member.personId)
      if (member.personId === draft.activePersonId) draft.activeOrganizationId = draft.memberships.find(item => item.personId === member.personId)?.organizationId ?? null
      return true
    }) === true
  }
  function setGrant(input: { personId: string; subjectId: string; scope: Grant['scope']; level: Grant['level'] | null }) {
    return mutate(draft => {
      requireManager()
      const orgId = organizationId()
      ensure(draft.memberships.some(item => item.organizationId === orgId && item.personId === input.personId), 'membership-required')
      ensure(draft.subjects.some(item => item.id === input.subjectId), 'subject-not-found')
      const inputScope = input.scope
      if (inputScope.kind === 'agreement') ensure(draft.agreements.some(item => item.id === inputScope.agreementId && item.organizationId === orgId && item.subjectIds.includes(input.subjectId)), 'agreement-scope-invalid')
      const matching = (grant: Grant) => grant.organizationId === orgId && grant.personId === input.personId && grant.subjectId === input.subjectId && grant.scope.kind === inputScope.kind && (grant.scope.kind !== 'agreement' || inputScope.kind !== 'agreement' || grant.scope.agreementId === inputScope.agreementId)
      draft.grants = draft.grants.filter(grant => !matching(grant))
      if (input.level) draft.grants.push({ id: nextId(draft, 'grant'), organizationId: orgId, personId: input.personId, subjectId: input.subjectId, scope: input.scope, level: input.level })
      return true
    }) === true
  }
  function createDraft(input: { templateId: string; context: BundleContext }) { return mutate(draft => createBundle({ state: draft, ...input, actorId: actorId(), organizationId: organizationId() }), 'draft-created') }
  function requireWritableBundle(draft: DemoState, id: string, action: PermissionAction) {
    const bundle = draft.bundles.find(item => item.id === id && item.organizationId === organizationId())
    if (!bundle) throw new Error('bundle-not-found')
    ensure(can(bundle, action), 'permission-denied')
    return bundle
  }
  function saveDraft(input: { bundleId: string; answers: Bundle['answers']; attachments?: Bundle['attachments'] }) {
    return mutate(draft => {
      const bundle = requireWritableBundle(draft, input.bundleId, 'edit')
      ensure(bundle.status === 'draft', 'draft-required')
      ensure(Object.keys(input.answers).every(id => bundle.forms.some(form => form.id === id)), 'form-not-found')
      if (input.attachments) ensure(input.attachments.every(item => bundle.forms.some(form => form.id === item.formId)), 'form-not-found')
      const updated = bundleSchema.parse({ ...bundle, answers: input.answers, attachments: input.attachments ?? bundle.attachments })
      bundle.answers = updated.answers
      bundle.attachments = updated.attachments
      bundle.updatedAt = new Date().toISOString()
      return true
    }, 'draft-saved') === true
  }
  function deleteDraft(id: string) { return mutate(draft => { requireWritableBundle(draft, id, 'delete'); removeDraft({ state: draft, bundleId: id, actorId: actorId() }); return true }, 'draft-deleted') === true }
  function submit(id: string) { return mutate(draft => { requireWritableBundle(draft, id, 'submit'); submitBundle({ state: draft, bundleId: id, actorId: actorId() }); return true }, 'submitted') === true }
  function withdraw(id: string) { return mutate(draft => { requireWritableBundle(draft, id, 'withdraw'); withdrawBundle({ state: draft, bundleId: id, actorId: actorId() }); return true }, 'withdrawn') === true }
  function saveResponse(input: { bundleId: string; requestId: string; text: string }) {
    return mutate(draft => {
      const bundle = requireWritableBundle(draft, input.bundleId, 'respond')
      ensure(bundle.status === 'information-requested', 'information-request-required')
      const request = bundle.requests.find(item => item.id === input.requestId)
      if (!request) throw new Error('request-not-found')
      request.responseDraft = input.text
      bundle.updatedAt = new Date().toISOString()
      return true
    }, 'response-saved') === true
  }
  function sendResponse(input: { bundleId: string; requestId: string; text: string }) { return mutate(draft => { requireWritableBundle(draft, input.bundleId, 'send-response'); sendBundleResponse({ state: draft, ...input, actorId: actorId() }); return true }, 'response-sent') === true }
  return { state: readonly(state), ready: readonly(ready), storageStatus: readonly(storageStatus), storageMessage: readonly(storageMessage), error: readonly(error), notice: readonly(notice), person, organization, membership, organizations, bundles, agreements, opportunities, canManage, initialize, resetDemo, clearFeedback, signIn, signOut, register, switchOrganization, setLocale, createOrganization, updateOrganization, invite, acceptInvitation, updateMembership, removeMembership, setGrant, levelFor, can, getBundle, getAgreement, getOpportunity, createDraft, saveDraft, deleteDraft, submit, withdraw, saveResponse, sendResponse }
}

import { describe, expect, test } from 'bun:test'
import { createPortalStore } from '../app/state/portal'
import type { DemoStorage } from '../app/state/portal'
import { STORAGE_KEY } from '../app/domain/persistence'
import { demoStateSchema } from '../app/domain/models'
import type { Bundle } from '../app/domain/models'
import { emptyClaimAnswer, emptyForecastAnswer, financialTotal } from '../app/survey'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const storage: DemoStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }
  return { data, store: createPortalStore(() => storage) }
}

describe('Portal local state commands', () => {
  test('fresh and reset demos require explicit sign-in', () => {
    const { data, store } = memoryStorage()
    store.initialize()
    expect(store.person.value).toBeUndefined()
    expect(store.organization.value).toBeUndefined()
    expect(store.canManage.value).toBe(false)
    expect(store.bundles.value).toEqual([])

    expect(store.signIn('person-alex')).toBe(true)
    expect(store.person.value?.id).toBe('person-alex')
    store.resetDemo()
    expect(store.person.value).toBeUndefined()
    expect(store.organization.value).toBeUndefined()
    expect(store.canManage.value).toBe(false)
    expect(store.bundles.value).toEqual([])

    const reloaded = createPortalStore(() => ({ getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }))
    reloaded.initialize()
    expect(reloaded.person.value).toBeUndefined()
    expect(reloaded.organization.value).toBeUndefined()
  })

  test('registration and organization creation persist without implicit business grants', () => {
    const { data, store } = memoryStorage()
    store.initialize()
    store.signOut()
    const person = store.register({ name: 'Local Newcomer' })
    expect(person?.name).toBe('Local Newcomer')
    expect(store.organization.value).toBeUndefined()
    const organization = store.createOrganization({ name: { en: 'Example Society', fr: 'Société exemple' }, registrationNumber: 'DEMO-NEW', address: '10 Fictional Street' })
    expect(organization?.id).toBeTruthy()
    expect(store.canManage.value).toBe(true)
    expect(store.agreements.value).toEqual([])
    expect(store.bundles.value).toEqual([])
    expect(store.createDraft({ templateId: 'template-application', context: { kind: 'application', opportunityId: 'opportunity-inclusive' } })).toBeNull()
    expect(store.error.value).toBe('permission')
    const reloaded = createPortalStore(() => ({ getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }))
    reloaded.initialize()
    expect(reloaded.person.value?.id).toBe(person?.id)
    expect(reloaded.organization.value?.id).toBe(organization?.id)
  })

  test('local invitation acceptance adds membership but requires explicit business grant', () => {
    const { store } = memoryStorage()
    store.initialize()
    expect(store.signIn('person-alex')).toBe(true)
    const invitation = store.invite({ name: 'Invited Person', role: 'member' })
    expect(invitation).not.toBeNull()
    if (!invitation) return
    expect(store.acceptInvitation(invitation.id)).toBe(true)
    expect(store.person.value?.id).toBe(invitation.personId)
    expect(store.membership.value?.role).toBe('member')
    expect(store.agreements.value).toEqual([])
    expect(store.invite({ name: 'Other', role: 'member' })).toBeNull()
    expect(store.signIn('person-alex')).toBe(true)
    const invitedPerson = store.state.value.people.find(person => person.id === invitation.personId)
    if (!invitedPerson) throw new Error('Invited persona was not created')
    expect(store.setGrant({ personId: invitedPerson.id, subjectId: 'application', scope: { kind: 'application' }, level: 'contributor' })).toBe(true)
    store.signIn(invitedPerson.id)
    const draft = store.createDraft({ templateId: 'template-application', context: { kind: 'application', opportunityId: 'opportunity-inclusive' } })
    expect(draft?.status).toBe('draft')
    if (!draft) return
    expect(store.submit(draft.id)).toBe(false)
    expect(store.error.value).toBe('permission-denied')
  })

  test('an accepted invitation cannot restore membership after removal', () => {
    const { store } = memoryStorage()
    store.initialize()
    expect(store.signIn('person-alex')).toBe(true)
    const invitation = store.invite({ name: 'Temporary Member', role: 'member' })
    if (!invitation) throw new Error('Invitation creation failed')
    expect(store.acceptInvitation(invitation.id)).toBe(true)
    const invitedMembership = store.membership.value
    if (!invitedMembership) throw new Error('Membership missing')
    store.signIn('person-alex')
    expect(store.removeMembership(invitedMembership.id)).toBe(true)
    expect(store.acceptInvitation(invitation.id)).toBe(false)
    expect(store.error.value).toBe('invitation-already-used')
  })

  test('organization switching prevents cross-organization mutation even for a member of both', () => {
    const { store } = memoryStorage()
    store.initialize()
    expect(store.signIn('person-alex')).toBe(true)
    const bundle = store.bundles.value.find(item => item.status === 'draft')
    if (!bundle) throw new Error('Seed draft missing')
    expect(store.switchOrganization('org-north')).toBe(true)
    expect(store.getBundle(bundle.id)).toBeUndefined()
    expect(store.deleteDraft(bundle.id)).toBe(false)
    expect(store.error.value).toBe('bundle-not-found')
    store.switchOrganization('org-maple')
    expect(store.getBundle(bundle.id)?.status).toBe('draft')
  })

  test('membership management preserves the last owner and owner has no business bypass', () => {
    const { store } = memoryStorage()
    store.initialize()
    expect(store.signIn('person-alex')).toBe(true)
    expect(store.updateMembership({ membershipId: 'membership-alex-maple', role: 'member' })).toBe(false)
    expect(store.error.value).toBe('last-owner')
    store.signIn('person-taylor')
    expect(store.canManage.value).toBe(true)
    expect(store.agreements.value).toEqual([])
    expect(store.createDraft({ templateId: 'template-application', context: { kind: 'application', opportunityId: 'opportunity-inclusive' } })).toBeNull()
  })

  test('corrupt storage is preserved until explicit Reset demo and does not affect other keys', () => {
    const { data, store } = memoryStorage({ [STORAGE_KEY]: '{broken', unrelated: 'keep' })
    store.initialize()
    expect(store.storageStatus.value).toBe('corrupt')
    store.setLocale('fr')
    expect(data.get(STORAGE_KEY)).toBe('{broken')
    store.resetDemo()
    expect(store.storageStatus.value).toBe('ready')
    expect(data.get('unrelated')).toBe('keep')
    expect(JSON.parse(data.get(STORAGE_KEY) ?? '{}').version).toBe(2)
  })

  test('blocked storage allows session work with a visible unavailable status', () => {
    const store = createPortalStore(() => { throw new Error('blocked') })
    store.initialize()
    expect(store.storageStatus.value).toBe('unavailable')
    expect(store.signIn('person-sam')).toBe(true)
    expect(store.person.value?.id).toBe('person-sam')
    expect(store.storageStatus.value).toBe('unavailable')
  })

  test('follow-up preparation preserves submitted answers and contributor cannot send', () => {
    const { store } = memoryStorage()
    store.initialize()
    expect(store.signIn('person-alex')).toBe(true)
    const bundle = store.bundles.value.find(item => item.status === 'information-requested')
    if (!bundle || !bundle.requests[0]) throw new Error('Seed information request missing')
    const original = JSON.parse(JSON.stringify(bundle.submitted))
    store.signIn('person-sam')
    expect(store.saveResponse({ bundleId: bundle.id, requestId: bundle.requests[0].id, text: 'Prepared locally.' })).toBe(true)
    expect(store.sendResponse({ bundleId: bundle.id, requestId: bundle.requests[0].id, text: 'Prepared locally.' })).toBe(false)
    store.signIn('person-alex')
    expect(store.sendResponse({ bundleId: bundle.id, requestId: bundle.requests[0].id, text: 'Sent locally.' })).toBe(true)
    expect(store.getBundle(bundle.id)?.status).toBe('under-review')
    expect(store.getBundle(bundle.id)?.submitted).toEqual(original)
    expect(store.withdraw(bundle.id)).toBe(false)
  })
  test.each(['claim', 'monthly', 'quarterly'] satisfies ('claim' | 'monthly' | 'quarterly')[])('%s keeps raw mixed decimal drafts through locale, restore, submission and frozen history', kind => {
    const { data, store } = memoryStorage()
    store.initialize()
    expect(store.signIn('person-alex')).toBe(true)
    const originalSnapshots = JSON.stringify(store.state.value.bundles.filter(bundle => bundle.submitted).map(({ id, submitted }) => ({ id, submitted })))
    const templateId = kind === 'claim' ? 'template-progress' : kind === 'monthly' ? 'template-monthly' : 'template-quarterly'
    const bundle = store.createDraft({ templateId, context: { kind: 'agreement', agreementId: kind === 'quarterly' ? 'agreement-skills' : 'agreement-community' } })
    if (!bundle) throw new Error('Financial draft not created')
    const form = bundle.forms.find(item => item.definition.questions.some(question => question.type === 'claim' || question.type === 'forecast'))
    const question = form?.definition.questions.find(item => item.type === 'claim' || item.type === 'forecast')
    if (!form || !question || question.type !== 'claim' && question.type !== 'forecast') throw new Error('Financial form missing')
    const answer = question.type === 'claim' ? { ...emptyClaimAnswer(), rows: [
      { id: 'r_1', categoryId: 'delivery', subsectionId: 'staff', description: 'Fictional work', amount: '0.10' },
      { id: 'r_2', categoryId: 'delivery', subsectionId: 'supplies', description: 'Fictional supplies', amount: '0,20' }
    ] } : emptyForecastAnswer(question.config)
    if ('amounts' in answer.rows[0]!) {
      for (const row of answer.rows) if ('amounts' in row) row.amounts.fill('0')
      const first = answer.rows[0], second = answer.rows[1]
      if (!first || !second || !('amounts' in first) || !('amounts' in second)) throw new Error('Forecast rows missing')
      first.amounts[0] = '0.10'; second.amounts[1] = '0,20'
    }
    const raw = JSON.stringify(answer)
    const answers: Bundle['answers'] = { ...bundle.answers, [form.id]: question.type === 'claim' ? { progress: 'Fictional progress', [question.id]: raw } : { plans: 'Fictional plans', [question.id]: raw } }
    if (kind === 'monthly') answers.project = { ...store.getBundle('application-draft')?.answers.project }
    const attachments = [{ id: 'financial-file', formId: form.id, name: 'fictional.txt', size: 12, type: 'text/plain' }]
    for (const amount of ['', ' ', 'oops']) {
      const unfinished = structuredClone(answer), first = unfinished.rows[0]
      if (!first) throw new Error('Financial row missing')
      if ('amount' in first) first.amount = amount
      else first.amounts[0] = amount
      const unfinishedRaw = JSON.stringify(unfinished)
      expect(store.saveDraft({ bundleId: bundle.id, answers: { ...answers, [form.id]: { ...answers[form.id], [question.id]: unfinishedRaw } }, attachments })).toBe(true)
      expect(store.getBundle(bundle.id)?.answers[form.id]?.[question.id]).toBe(unfinishedRaw)
      expect(store.submit(bundle.id)).toBe(false)
      expect(store.getBundle(bundle.id)?.status).toBe('draft')
      expect(store.getBundle(bundle.id)?.submitted).toBeNull()
    }
    expect(store.saveDraft({ bundleId: bundle.id, answers, attachments })).toBe(true)
    store.setLocale('fr')
    expect(store.getBundle(bundle.id)?.answers[form.id]?.[question.id]).toBe(raw)
    const reload = () => {
      const restored = createPortalStore(() => ({ getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }))
      restored.initialize()
      return restored
    }
    const restored = reload()
    expect(restored.getBundle(bundle.id)?.answers[form.id]?.[question.id]).toBe(raw)
    expect(financialTotal(question, raw)).toBe('0.30')
    expect(restored.submit(bundle.id)).toBe(true)
    expect(restored.getBundle(bundle.id)?.status).toBe('submitted')
    const snapshot = JSON.stringify(restored.getBundle(bundle.id)?.submitted)
    expect(restored.getBundle(bundle.id)?.submitted?.answers[form.id]?.[question.id]).toBe(raw)
    expect(JSON.stringify(restored.getBundle(bundle.id)?.submitted?.forms)).toBe(JSON.stringify(bundle.forms))
    expect(JSON.stringify(restored.getBundle(bundle.id)?.submitted?.attachments)).toBe(JSON.stringify(attachments))
    restored.setLocale('en')
    expect(JSON.stringify(restored.getBundle(bundle.id)?.submitted)).toBe(snapshot)
    const later = demoStateSchema.parse(JSON.parse(data.get(STORAGE_KEY) ?? 'null'))
    const live = later.bundles.find(item => item.id === bundle.id), template = later.templates.find(item => item.id === templateId)
    if (!live || !template || !live.forms[0] || !template.forms[0]) throw new Error('Saved financial context missing')
    live.forms[0].definition.title.en = 'Later live form title'
    template.forms[0].definition.title.en = 'Later template title'
    live.answers[form.id] = { [question.id]: 'Later live answer' }
    data.set(STORAGE_KEY, JSON.stringify(later))
    const changed = reload()
    expect(changed.storageStatus.value).toBe('ready')
    expect(JSON.stringify(changed.getBundle(bundle.id)?.submitted)).toBe(snapshot)
    expect(changed.withdraw(bundle.id)).toBe(true)
    expect(changed.getBundle(bundle.id)?.status).toBe('withdrawn')
    expect(JSON.stringify(changed.getBundle(bundle.id)?.submitted)).toBe(snapshot)
    expect(JSON.stringify(changed.state.value.bundles.filter(item => item.id !== bundle.id && item.submitted).map(({ id, submitted }) => ({ id, submitted })))).toBe(originalSnapshots)
  })
})

import { describe, expect, test } from 'bun:test'
import { createSeedState, demoStateSchema, can, canManageOrganization, visibleAgreements, submitBundle, withdrawBundle, sendResponse, deleteDraft, createBundle, validateBundle, parseMoney, totalMoney, formatMoney, readDemoState, loadDemoState, saveDemoState } from '../app/domain'
import type { DemoState } from '../app/domain'

const access = (personId = 'person-alex', agreementId = 'agreement-community', subjectId = 'delivery', organizationId = 'org-maple') => ({ personId, organizationId, subjectId, context: { kind: 'agreement' as const, agreementId } })
const byId = (state: DemoState, id: string) => { const result = state.bundles.find(b => b.id === id); if (!result) throw new Error(id); return result }

describe('explicit scoped business permissions', () => {
  test('membership administration never confers business permissions', () => {
    const state = createSeedState()
    expect(canManageOrganization(state, 'org-maple', 'person-taylor')).toBe(true)
    expect(can(state, access('person-taylor'), 'read')).toBe(false)
    state.grants = state.grants.filter(g => g.personId !== 'person-alex')
    expect(canManageOrganization(state, 'org-maple', 'person-alex')).toBe(true)
    expect(can(state, access(), 'submit')).toBe(false)
  })
  test('Viewer Contributor Manager capabilities are cumulative', () => {
    const state = createSeedState()
    for (const [personId, read, edit, submit] of [['person-jules', true, false, false], ['person-sam', true, true, false], ['person-alex', true, true, true]] satisfies [string, boolean, boolean, boolean][]) {
      expect(can(state, access(personId), 'read')).toBe(read)
      expect(can(state, access(personId), 'edit')).toBe(edit)
      expect(can(state, access(personId), 'respond')).toBe(edit)
      expect(can(state, access(personId), 'submit')).toBe(submit)
    }
  })
  test('agreement grants isolate organizations agreements and subjects', () => {
    const state = createSeedState()
    expect(can(state, access('person-sam', 'agreement-community', 'planning'), 'read')).toBe(false)
    expect(can(state, access('person-sam', 'agreement-skills'), 'read')).toBe(false)
    expect(can(state, access('person-sam', 'agreement-north', 'delivery', 'org-north'), 'read')).toBe(false)
    expect(visibleAgreements(state, 'org-maple', 'person-sam').map(a => a.id)).toEqual(['agreement-community'])
    expect(can(state, { personId: 'person-sam', organizationId: 'org-maple', subjectId: 'application', context: { kind: 'application', opportunityId: 'opportunity-inclusive' } }, 'create')).toBe(true)
    expect(can(state, { personId: 'person-sam', organizationId: 'org-maple', subjectId: 'application', context: { kind: 'application', opportunityId: 'opportunity-digital' } }, 'create')).toBe(true)
  })
})
describe('lifecycle and immutable submitted history', () => {
  test('new submissions stay Submitted and snapshot answers and definitions', () => {
    const state = createSeedState()
    const bundle = byId(state, 'submission-draft')
    expect(validateBundle(bundle)).toEqual({})
    submitBundle({ state, bundleId: bundle.id, actorId: 'person-alex', now: '2026-11-10T10:00:00Z' })
    expect(bundle.status).toBe('submitted')
    const before = JSON.stringify(bundle.submitted)
    bundle.answers.progress = { progress: 'Changed draft object' }
    bundle.forms[0]!.definition.title.en = 'Changed template'
    expect(JSON.stringify(bundle.submitted)).toBe(before)
  })
  test('only a Manager can withdraw only from Submitted', () => {
    const state = createSeedState()
    expect(() => withdrawBundle({ state, bundleId: 'submission-submitted', actorId: 'person-sam' })).toThrow()
    for (const bundleId of ['submission-draft', 'submission-review', 'submission-follow-up', 'submission-completed', 'submission-withdrawn']) expect(() => withdrawBundle({ state, bundleId, actorId: 'person-alex' })).toThrow()
    const bundle = byId(state, 'submission-submitted')
    const answers = JSON.stringify(bundle.submitted)
    bundle.outcome = { label: { en: 'Pending decision', fr: 'Décision en attente' }, classification: 'undecided' }
    withdrawBundle({ state, bundleId: bundle.id, actorId: 'person-alex' })
    expect(bundle.status).toBe('withdrawn')
    expect(JSON.stringify(bundle.submitted)).toBe(answers)
    expect(bundle.outcome?.classification).toBe('undecided')
    expect(() => deleteDraft({ state, bundleId: bundle.id, actorId: 'person-alex' })).toThrow()
  })
  test('follow-up preserves original answers and appends response history', () => {
    const state = createSeedState()
    const bundle = byId(state, 'submission-follow-up')
    const before = JSON.stringify(bundle.submitted)
    const requestId = bundle.requests[0]!.id
    expect(() => sendResponse({ state, bundleId: bundle.id, requestId, text: 'Clarification', actorId: 'person-sam' })).toThrow()
    expect(() => sendResponse({ state, bundleId: bundle.id, requestId, text: ' ', actorId: 'person-alex' })).toThrow()
    sendResponse({ state, bundleId: bundle.id, requestId, text: 'Fictional workshop cost explanation.', actorId: 'person-alex' })
    expect(bundle.status).toBe('under-review')
    expect(bundle.requests[0]!.responses).toHaveLength(1)
    expect(JSON.stringify(bundle.submitted)).toBe(before)
  })
  test('closed opportunities block creation and submission, history remains readable', () => {
    const state = createSeedState()
    expect(() => createBundle({ state, templateId: 'template-application', organizationId: 'org-maple', actorId: 'person-alex', context: { kind: 'application', opportunityId: 'opportunity-closed' } })).toThrow()
    const bundle = byId(state, 'application-draft')
    bundle.context = { kind: 'application', opportunityId: 'opportunity-closed' }
    expect(() => submitBundle({ state, bundleId: bundle.id, actorId: 'person-alex' })).toThrow()
    expect(byId(state, 'submission-closed').submitted).not.toBeNull()
  })
  test('outcome is independent of lifecycle', () => {
    const state = createSeedState()
    const bundle = byId(state, 'submission-review')
    bundle.outcome = { label: { en: 'Awaiting allocation', fr: 'En attente d’attribution' }, classification: 'undecided' }
    expect(demoStateSchema.safeParse(state).success).toBe(true)
    expect(bundle.status).toBe('under-review')
  })
})
describe('exact currency', () => {
  test('preserves blank invalid and explicit zero', () => {
    expect(parseMoney('')).toEqual({ kind: 'blank' })
    expect(parseMoney('0')).toEqual({ kind: 'valid', cents: 0n })
    expect(parseMoney('12.345')).toEqual({ kind: 'invalid' })
    expect(parseMoney('Infinity')).toEqual({ kind: 'invalid' })
    expect(totalMoney(['0.10', '0.20'])).toEqual({ kind: 'valid', cents: 30n })
    expect(totalMoney(['0', ''])).toEqual({ kind: 'blank' })
    expect(totalMoney(['0', 'x'])).toEqual({ kind: 'invalid' })
  })
  test('large amounts stay exact through formatting', () => {
    expect(parseMoney('9007199254740993.99')).toEqual({ kind: 'valid', cents: 900719925474099399n })
    expect(formatMoney('9007199254740993.99', 'en')).toBe('CAD 9,007,199,254,740,993.99')
    expect(formatMoney('-0.05', 'fr')).toBe('-0,05 CAD')
  })
})
describe('persistence recovery', () => {
  test('all seed definitions and records round-trip with snapshot history', () => {
    const state = createSeedState()
    const parsed = demoStateSchema.safeParse(state)
    if (!parsed.success) throw parsed.error
    expect(readDemoState(JSON.stringify(state))).toEqual({ kind: 'restored', state })
    expect(readDemoState(null).kind).toBe('fresh')
  })
  test('malformed unknown-version and dangling-grant state recover explicitly', () => {
    expect(readDemoState('{broken').kind).toBe('corrupt')
    const state = createSeedState()
    expect(readDemoState(JSON.stringify({ ...state, version: 99 })).kind).toBe('corrupt')
    state.grants[0]!.organizationId = 'missing'
    expect(readDemoState(JSON.stringify(state)).kind).toBe('corrupt')
  })
  test('storage denial and quota errors retain usable session state', () => {
    expect(loadDemoState({ getItem() { throw new Error('Denied') }, setItem() {} }).kind).toBe('unavailable')
    expect(saveDemoState({ setItem() { throw new Error('Quota') } }, createSeedState()).ok).toBe(false)
  })
})

import { expect, test } from 'bun:test'
import { createFormDefinition } from '@gcs-ssc-portal-portail/forms'
import { applicationChecksSchema } from '../../shared/applicationChecks'
import { applicationSetupCommand } from '../app/domain/applicationSetup'
import { currentSetup, nextSetup, releaseMatches } from '../server/domain/application-release'

const forms = [{ formId: 'alpha', revision: 2 }, { formId: 'beta', revision: 1 }]
const eligibility = { en: 'Registered charities', fr: 'Organismes de bienfaisance enregistrés' }
const options = { actor: 'editor', now: '2026-02-01T00:00:00.000Z', eligibility }
const publish = applicationSetupCommand.parse({
  action: 'publish', forms, acknowledged: true, expectedRevision: 0, contextRevision: 3,
})
const released = nextSetup(currentSetup(), publish, options)
const selection = { revision: 1, forms, eligibility }

test('one field-set version covers the fixed checks and expires on a version change', () => {
  expect([released.acknowledgedVersion, ...Object.keys(applicationChecksSchema.shape).sort()]).toEqual([
    1, 'amountCents', 'confirmed', 'eligible', 'legalName', 'organizationType', 'registeredAddress', 'spendingLocation',
  ])
  const stale = currentSetup({ ...released, acknowledgedVersion: 2 })
  expect(stale.acknowledged).toBe(false)
  expect(releaseMatches(stale, selection)).toBe(false)
})

test('draft JSON remains separate from released definitions and acknowledgement keeps its original editor', () => {
  const workingDefinition = { formId: '1', definition: { ...createFormDefinition(), pages: [], questions: [] } }
  const draft = nextSetup(currentSetup(), { ...publish, action: 'save', forms: [], workingDefinition }, options)
  expect(draft).toMatchObject({ published: false, workingDefinition, revision: 1 })
  expect(() => nextSetup(draft, publish, options)).toThrow()
  const later = { ...options, actor: 'publisher', now: '2026-02-02T00:00:00.000Z' }
  const next = nextSetup(draft, { ...publish, expectedRevision: 1 }, later)
  expect(next).toMatchObject({ acknowledgedBy: options.actor, acknowledgedAt: options.now,
    publishedBy: later.actor, publishedAt: later.now, createdAt: options.now, eligibility, forms })
  expect(next.workingDefinition).toBeUndefined()
})

test('release requires complete review and listing publication requires the exact pairing', () => {
  for (const change of [{ forms: [] }, { acknowledged: false }, { workingDefinition: { formId: '1', definition: createFormDefinition() } }])
    expect(() => nextSetup(currentSetup(), { ...publish, ...change }, options)).toThrow()
  expect(() => nextSetup(currentSetup(), publish, { ...options, eligibility: { ...eligibility, fr: ' ' } })).toThrow()
  expect(releaseMatches(released, selection)).toBe(true)
  for (const change of [{ revision: 0 }, { forms: forms.toReversed() }, { forms: forms.slice(1) },
    { eligibility: { ...eligibility, en: 'Changed' } }, { eligibility: { ...eligibility, fr: 'Modifié' } }])
    expect(releaseMatches(released, { ...selection, ...change })).toBe(false)
})

test('unpublishing preserves the frozen bundle and requires a separate edit', () => {
  const input = { ...publish, expectedRevision: 1 }
  expect(() => nextSetup(released, { ...input, action: 'save' }, options)).toThrow()
  expect(() => nextSetup(released, { ...input, action: 'unpublish', forms: [] }, options)).toThrow()
  const draft = nextSetup(released, { ...input, action: 'unpublish' }, options)
  expect(draft).toMatchObject({ revision: 2, published: false, forms })
  expect(releaseMatches(draft, { ...selection, revision: 2 })).toBe(false)
  expect(releaseMatches(released, selection)).toBe(true)
})

test('reject duplicate forms, partial publication identity and supplied release evidence', () => {
  for (const change of [{ forms: [...forms, ...forms] }, { action: 'unpublish', organizationId: '2' },
    { organizationId: '2', publicationId: '7' }, { publishedBy: 'other' }, { acknowledgedVersion: 2 }])
    expect(applicationSetupCommand.safeParse({ ...publish, ...change }).success).toBe(false)
})

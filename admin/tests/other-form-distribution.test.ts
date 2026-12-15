import { expect, test } from 'bun:test'
import { distributeQuestionnaire } from '../server/domain/other-form-distribution'
import type { Publication } from '../server/domain/publication'
import { activity } from './fixtures/forms'

const ordinary = { formId: '1', revision: 1, definition: activity }
const issued = { ...ordinary, formId: '2', otherForm: { maxRuns: 1 } }
const revised = { ...issued, revision: 2, otherForm: { maxRuns: null } }
const last = { ...issued, formId: '3' }
const published: Publication = {
  formatVersion: 1, agencyId: '11', organizationId: '22', contextId: '33', contextRevision: 2,
  publicationId: '44', context: {
    kind: 'agreement', streamId: '5', title: { en: 'Workshop', fr: 'Atelier' },
    opensAt: '2025-01-01T00:00:00Z', closesAt: '2030-01-01T00:00:00Z', financial: [],
  },
  bundles: [
    { subject: 'agreement', forms: [ordinary, issued, last] },
    { subject: 'claim', forms: [ordinary] },
  ],
}

test('distribution replaces the exact Other form in place and leaves the issued publication untouched', () => {
  const snapshot = structuredClone(published)
  const next = distributeQuestionnaire(published, { publicationId: '45', form: revised })
  expect(next).toEqual({
    ...published, publicationId: '45',
    bundles: [{ subject: 'agreement', forms: [ordinary, revised, last] }, published.bundles[1]],
  })
  expect(published).toEqual(snapshot)
})

test('distribution appends new forms and never converts an ordinary agreement form', () => {
  const added = { ...issued, formId: '4' }
  const next = distributeQuestionnaire(published, { publicationId: '46', form: added })
  expect(next?.bundles[0]?.forms).toEqual([ordinary, issued, last, added])
  const financialOnly = { ...published, bundles: published.bundles.slice(1) }
  const first = distributeQuestionnaire(financialOnly, { publicationId: '47', form: added })
  expect(first?.bundles).toEqual([...financialOnly.bundles, { subject: 'agreement', forms: [added] }])
  expect(distributeQuestionnaire(published, { publicationId: '48', form: { ...issued, formId: '1' } })).toBeUndefined()
})

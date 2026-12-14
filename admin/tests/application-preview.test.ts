import { expect, test } from 'bun:test'
import { nextTick, reactive } from 'vue'
import { awardHint, previewRevisions, useApplicationRehearsal } from '../app/domain/applicationPreview'
import { sharedOpportunity } from '../app/domain/production'
import type { FormRevision } from '../app/domain/production'
import { activity } from './fixtures/forms'

function fixture() {
  const title = { en: 'Arts & <education>', fr: 'Arts et éducation' }
  const opportunity = sharedOpportunity.parse({
    id: 'arts', revision: 6, context: {
      title, businessReference: 'ART', supportEmail: 'arts@example.com', kind: 'opportunity',
      streams: [{ id: 'stream', title }], information: {
        eligibility: { en: 'Local groups', fr: 'Groupes locaux' }, minimumCents: 0, maximumCents: 20000,
      },
    },
  })
  const forms: FormRevision[] = [{ formId: 'activity', revision: 3, definition: structuredClone(activity) }]
  return reactive({ opportunity, applicationRevision: 8, forms })
}

test('eligibility exit, checks, conditionals, review, back and restart stay local', async () => {
  const source = fixture()
  const session = useApplicationRehearsal(source)
  expect(session.next()).toBe(false)
  session.checks.value.eligible = 'no'
  session.next()
  expect(session.denied.value).toBe(true)
  expect(session.index.value).toBe(0)
  session.back()
  expect(session.denied.value).toBe(false)
  session.checks.value.eligible = 'yes'
  session.next()
  expect(session.next()).toBe(false)
  Object.assign(session.checks.value, {
    legalName: 'Private test', organizationType: 'Association', registeredAddress: 'Here',
    confirmed: 'yes', spendingLocation: 'There', amountCents: '200.01',
  })
  expect(session.next()).toBe(false)
  session.checks.value.amountCents = '200,00'
  expect(session.next()).toBe(true)
  session.answers.value[0] = { q_1: 'Test answer', q_2: 'Details', q_3: 'yes' }
  expect(session.next()).toBe(false)
  session.answers.value[0].q_3 = 'no'
  expect(session.next()).toBe(true)
  expect(session.current.value).toBeUndefined()
  session.back()
  expect(session.current.value?.page.id).toBe('details')
  expect(session.answers.value[0]?.q_1).toBe('Test answer')
  session.restart()
  expect(session.answers.value).toEqual([{}])
  expect(session.checks.value.eligible).toBe('')
  session.answers.value[0] = { q_1: 'Stale' }
  source.applicationRevision++
  await nextTick()
  expect(session.answers.value).toEqual([{}])
  session.answers.value[0] = { q_1: 'Stale' }
  source.forms[0]!.revision++
  await nextTick()
  expect(session.answers.value).toEqual([{}])
})

test('an explicit ending stops all questionnaires until Back changes the branch or Restart clears it', () => {
  const source = fixture()
  const definition = source.forms[0]!.definition
  const page = definition.pages[0]!
  definition.pages.push({ ...page, id: 'later', questionIds: ['q_4'], groups: [] })
  page.questionIds = page.questionIds.filter(id => id !== 'q_4')
  page.next = { kind: 'end' }
  page.branches.push({
    when: { match: 'all', conditions: [{ questionId: 'q_3', operator: 'equals', value: 'yes' }] },
    destination: { kind: 'end', message: { en: 'Done', fr: 'Terminé' } },
  })
  source.forms.push({ formId: 'second', revision: 11, definition: structuredClone(activity) })
  const session = useApplicationRehearsal(source)
  Object.assign(session.checks.value, {
    eligible: 'yes', confirmed: 'yes', legalName: 'Example', registeredAddress: 'Here', organizationType: 'Club',
    amountCents: '0', spendingLocation: 'There',
  })
  session.next()
  session.next()
  session.answers.value[0] = { q_1: 'First', q_2: 'Details', q_3: 'yes', q_4: 'Hidden' }
  expect(session.next()).toBe(true)
  expect(session.routes.value[0]?.route.ending?.fr).toBe('Terminé')
  expect(session.routes.value[0]?.route.answers.q_4).toBeUndefined()
  expect(session.current.value).toBeUndefined()
  expect(session.routes.value).toHaveLength(1)
  expect(session.next()).toBe(false)
  expect(session.ending.value).toEqual({ en: 'Done', fr: 'Terminé' })
  session.back()
  expect(session.current.value?.page.id).toBe('details')
  expect(session.ending.value).toBeUndefined()
  session.answers.value[0]!.q_3 = 'no'
  expect(session.next()).toBe(true)
  expect(session.current.value?.form.revision).toBe(11)
  expect(session.next()).toBe(false)
  session.answers.value[1] = { q_1: 'Second', q_2: 'Details', q_3: 'no' }
  expect(session.next()).toBe(true)
  expect(session.ending.value).toBeUndefined()
  expect(session.routes.value.map(item => item.route.answers.q_1)).toEqual(['First', 'Second'])
})

test('rehearsal shows the selected application and listing revisions in each language', () => {
  const source = fixture()
  expect(previewRevisions(source, 'en')).toBe('Application revision 8 · Listing revision 6')
  expect(previewRevisions(source, 'fr')).toBe('Révision de la demande 8 · Révision de l’annonce 6')
  expect(awardHint(source.opportunity, 'en')).toBe('Minimum $0.00 · Maximum $200.00')
})

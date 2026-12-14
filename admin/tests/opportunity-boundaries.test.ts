import { expect, test } from 'bun:test'
import { resolveQuestionnaires } from '../app/domain/applicationBuilder'
import { awardHint } from '../app/domain/applicationPreview'
import { dependency, ordered } from '../app/domain/applicationSections'
import { listingCommand, listingDraft, listingErrors, listingValue } from '../app/domain/opportunityListing'
import { reportPage } from '../app/domain/opportunityReports'
import { sharedOpportunity } from '../app/domain/production'
import { activity } from './fixtures/forms'

const title = { en: 'River', fr: 'Rivière' }
const second = { en: 'Forest', fr: 'Forêt' }
const opportunity = sharedOpportunity.parse({
  id: '12', revision: 1, context: {
    title, kind: 'opportunity', businessReference: 'R12', supportEmail: 'river@example.test',
    streams: [{ id: '4', title }],
  },
})

test('unscheduled listings round-trip catalogue labels and ordered prose independently of the edit locale', async () => {
  expect(listingValue(opportunity, 'opensAt', 'en')).toBeUndefined()
  for (const key of ['regions', 'applicants', 'objectives', 'summary'] as const) {
    const draft = listingDraft(opportunity, key, 'en')
    const multiple = key === 'applicants' || key === 'objectives'
    draft.rows = multiple ? [title, second] : [title]
    const command = await listingCommand({ opportunity, key, draft })
    expect(command.window).toBeUndefined()
    const saved = { ...opportunity, context: { ...opportunity.context, information: command.information } }
    expect(listingValue(saved, key, 'fr')).toBe(multiple ? 'Rivière\nForêt' : 'Rivière')
    const edited = listingDraft(saved, key, 'fr')
    expect(edited.rows).toEqual(draft.rows)
    edited.rows[0]!.en = 'Changed'
    expect(listingValue(saved, key, 'en')).toBe(multiple ? 'River\nForest' : 'River')
  }
})

test('listing limits apply to trimmed translations and commands reject missing rows and invalid amounts', async () => {
  for (const [key, limit] of [['regions', 120], ['objectives', 255], ['description', 5000]] as const) {
    const draft = listingDraft(opportunity, key, 'fr')
    draft.rows = [{ en: ' ' + 'a'.repeat(limit), fr: 'é'.repeat(limit + 1) }]
    expect([...listingErrors(key, draft, opportunity)]).toEqual([['row-0fr', 'text']])
  }
  const draft = listingDraft(opportunity, 'totalCents', 'en')
  await expect(listingCommand({ opportunity, key: 'totalCents', draft })).rejects.toThrow('Invalid amount')
  draft.rows = []
  await expect(listingCommand({ opportunity, key: 'summary', draft })).rejects.toThrow('Missing listing row')
})

test('localized opening dates use the UTC day even near midnight', () => {
  const scheduled = { ...opportunity, context: { ...opportunity.context,
    opensAt: '2028-01-01T00:01:00Z', closesAt: '2028-01-02T00:01:00Z' } }
  expect(listingValue(scheduled, 'opensAt', 'fr')).toContain('1 janvier 2028')
  expect(listingValue(scheduled, 'closesAt', 'en')).toContain('January 2, 2028')
})

test('an agreement publication cannot satisfy a missing application pin', () => {
  const pin = { formId: '5', revision: 2 }
  const publication = {
    publicationId: '6', sequence: 1, publishedAt: '2027-01-01T00:00:00Z',
    payload: {
      contextRevision: 1, context: { opensAt: '2027-01-01T00:00:00Z', closesAt: '2027-03-01T00:00:00Z' },
      contextId: '12', organizationId: '8',
      bundles: [{ subject: 'agreement' as const, forms: [{ ...pin, definition: activity }] }],
    },
  }
  expect(resolveQuestionnaires([pin], { forms: [], publications: [publication] })).toEqual([undefined])
})

test('ordering keeps nested fields and detects dangling branch, group and title references', () => {
  const definition = structuredClone(activity)
  const page = definition.pages[0]!
  definition.questions.reverse()
  expect(ordered(definition, [page]).questions).toEqual(activity.questions)
  const when = { match: 'all' as const, conditions: [{ questionId: 'removed', operator: 'answered' as const }] }
  page.branches.push({ when, destination: { kind: 'end', message: title } })
  expect(dependency(definition)).toBe('details → removed')
  page.groups[0]!.visibleWhen = when
  expect(dependency(definition)).toBe('group_q_5 → removed')
  expect(dependency({ ...definition, submissionTitleQuestionId: 'old' })).toBe('old')
})

test('preview omits the funding range when neither limit is configured', () => {
  expect(awardHint(opportunity, 'fr')).toBe('')
})

test('report pages preserve distinct revisions and reject invalid lifecycle data on later entries', () => {
  const entry = {
    id: '1', organizationId: '2', publicationId: '3', revision: 4, contextRevision: 5, applicationRevision: 6,
    submittedAt: '2027-01-01T00:00:00Z', state: 'cancelled', status: null,
  }
  const page = { entries: [entry], more: true }
  expect(reportPage.parse(page)).toEqual(page)
  for (const change of [{ state: 'draft' }, { applicationRevision: -1 }, { contextRevision: 1.2 }, { submittedAt: 'yesterday' }]) {
    expect(reportPage.safeParse({ ...page, entries: [entry, { ...entry, id: '9', ...change }] }).success).toBe(false)
  }
})

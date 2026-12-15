import { expect, test } from 'bun:test'
import { routeRecordId } from 'portal-portail-record-ids'
import { applicationDestination, audienceStatus, currentPublication, reviewedPublication } from '../app/domain/opportunityAudience'
import { currentPublications, sharedOpportunity } from '../app/domain/production'

const context = { opensAt: '2030-01-01T00:00:00Z', closesAt: '2030-01-02T00:00:00Z' }
const entry = {
  publicationId: '7', sequence: 5, publishedAt: '2029-12-01T00:00:00Z',
  payload: { context, organizationId: '5', contextId: '4', contextRevision: 4, applicationRevision: 3, bundles: [] },
}
const title = { en: 'Workshops', fr: 'Ateliers' }
const option = { id: '1', title }
const opportunity = sharedOpportunity.parse({
  id: '4', revision: 9, context: {
    ...context, title, kind: 'opportunity', streams: [option], businessReference: 'A', supportEmail: 'a@example.org',
    information: {
      summary: title, applicants: [option], regions: [option], funder: option,
      minimumCents: 0, maximumCents: 100, totalCents: 100,
      eligibility: title, description: title, relevantDates: title, objectives: [title], instructions: title, supportSkipped: true,
    },
  },
})
const setup = {
  revision: 8, published: true, acknowledged: true, eligibility: title,
  forms: [{ formId: '12', revision: 5 }, { formId: '11', revision: 3 }],
}

test('audience uses the published window and most recent publication for each organization', () => {
  const open = Date.parse(context.opensAt)
  const close = Date.parse(context.closesAt)
  const paused = { ...entry, sequence: 6, payload: { ...entry.payload, intakePaused: true } }
  expect([open - 1, open, close - 1, close].map(now => audienceStatus(entry, now)))
    .toEqual(['scheduled', 'accepting', 'accepting', 'closed'])
  expect(audienceStatus(paused, open)).toBe('paused')
  const other = { ...entry, publicationId: '8', payload: { ...entry.payload, organizationId: '9' } }
  const retired = { ...entry, sequence: 7, payload: { ...entry.payload, retired: true } }
  expect(currentPublications([paused, entry, other], '4')).toEqual([paused, other])
  expect(currentPublications([retired, entry, other], '4')).toEqual([other])
  expect(currentPublications([entry], '99')).toEqual([])
})

test('confirmation freezes only the selected organization and ordered release', () => {
  const command = reviewedPublication(opportunity, setup, '5', undefined)
  expect(command).toEqual({
    contextId: '4', organizationId: '5', contextRevision: 9, applicationRevision: 8,
    bundles: [{ subject: 'application', forms: setup.forms }],
  })
  expect(command?.bundles[0]?.forms[0]).not.toBe(setup.forms[0])
  for (const changes of [{ published: false }, { acknowledged: false }, { forms: [] }, { eligibility: { ...title, fr: 'Autre' } }])
    expect(reviewedPublication(opportunity, { ...setup, ...changes }, '5', undefined)).toBeUndefined()
  expect(reviewedPublication(opportunity, setup, '', undefined)).toBeUndefined()
  expect(reviewedPublication({ ...opportunity, context: { ...opportunity.context, information: {} } }, setup, '5', undefined)).toBeUndefined()
})

test('changing the listing cannot reopen a paused application release for the selected recipient', () => {
  const paused = { ...entry, payload: { ...entry.payload, intakePaused: true, applicationRevision: setup.revision } }
  expect(reviewedPublication(opportunity, setup, '5', paused)).toBeUndefined()
  expect(reviewedPublication(opportunity, { ...setup, revision: 10 }, '5', paused)?.applicationRevision).toBe(10)
  expect(reviewedPublication(opportunity, setup, '5', entry)?.organizationId).toBe('5')
})

test('localized destination keeps the selected agency and organization', () => {
  const id = routeRecordId('opportunity', '4')
  const query = '?organization=' + routeRecordId('organization', '5') + '&agency=' + routeRecordId('agency', '2')
  expect(applicationDestination('2', '4', '5', 'fr')).toBe('/fr/financement/' + id + '/presenter-une-demande' + query)
  expect(applicationDestination('2', '4', '5', 'en')).toBe('/en/funding/' + id + '/apply' + query)
})

test('only the active listing and application pair is already current for the organization', () => {
  const listing = { revision: 4 }
  const form = { revision: 3, published: true }
  expect(currentPublication(entry, listing, form)).toBe(true)
  expect(currentPublication(undefined, listing, form)).toBe(false)
  expect(currentPublication(entry, { revision: 5 }, form)).toBe(false)
  expect(currentPublication(entry, listing, { ...form, revision: 4 })).toBe(false)
  expect(currentPublication(entry, listing, { ...form, published: false })).toBe(false)
  expect(currentPublication({ ...entry, payload: { ...entry.payload, intakePaused: true } }, listing, form)).toBe(false)
})

import { expect, test } from 'bun:test'
import { listingComplete, listingTasks, opportunityInformationSchema } from '../../shared/opportunitySetup'
import { publication } from '../server/domain/publication'
import { sharedOpportunityWrite } from '../app/domain/production'

const title = { en: 'Workshops', fr: 'Ateliers' }
const option = { id: 'local', title }
const information = {
  summary: title, applicants: [option], regions: [option], funder: option,
  minimumCents: 0, maximumCents: 0, totalCents: 0,
  eligibility: title, description: title, relevantDates: title, objectives: [title],
  instructions: title, supportSkipped: true, links: [{ label: title, url: 'https://example.org' }],
}
const window = { opensAt: '2030-01-01T00:00:00Z', closesAt: '2030-01-01T00:00:01Z' }
const identity = { businessReference: 'A-12', supportEmail: 'staff@example.org' }
const listing = { ...window, information }

test('listing tasks follow saved content, selection, explicit skip and deliberate clears', () => {
  expect(listingTasks({}, false).every(task => task.status === 'empty')).toBe(true)
  expect([...new Set(listingTasks(listing, true).map(task => task.group))]).toEqual([1, 2, 3, 4, 5])
  expect(listingComplete(listing, true)).toBe(true)
  expect(listingComplete(listing, false)).toBe(false)
  for (const key of Object.keys(information).filter(key => key !== 'links')) {
    const cleared = { ...information, [key]: undefined }
    expect(listingComplete({ ...window, information: cleared }, true)).toBe(false)
  }
  expect(listingComplete({ ...window, information: { ...information, supportSkipped: false, support: title } }, true)).toBe(true)
  expect(listingTasks({ opensAt: window.opensAt }, false)).toContainEqual({ key: 'opensAt', group: 3, status: 'partial' })
  expect(listingComplete({ ...listing, closesAt: window.opensAt }, true)).toBe(false)
})

test('invalid award ranges, unsafe links and incomplete translations prevent completion', () => {
  for (const invalid of [
    { minimumCents: 1 }, { maximumCents: 1 }, { totalCents: -1 }, { minimumCents: 0.1 },
    { support: title }, { objectives: [] }, { eligibility: { ...title, fr: ' ' } },
    { links: [{ label: title, url: 'javascript:alert(1)' }] },
  ]) {
    const edited = { ...information, ...invalid }
    expect(opportunityInformationSchema.safeParse(edited).success).toBe(false)
    expect(listingTasks({ ...window, information: edited }, true).some(task => task.status === 'partial')).toBe(true)
  }
  expect(opportunityInformationSchema.safeParse({ minimumCents: 2, totalCents: 1 }).success).toBe(false)
})

test('writes trim identity fields and reject missing identity and staff attribution', () => {
  const input = { id: '1', expectedRevision: 0, title, streamIds: ['2'], ...identity }
  expect(sharedOpportunityWrite.parse({ ...input, businessReference: ' A-12 ' })).toEqual(input)
  for (const invalid of [{ supportEmail: undefined }, { businessReference: undefined }, { updatedBy: 'Editor' }]) {
    expect(sharedOpportunityWrite.safeParse({ ...input, ...invalid }).success).toBe(false)
  }
})

test('publication preserves contact, guidance, pause and revision without leaking editor fields', () => {
  const context = { kind: 'opportunity', ...listing, ...identity, title, streams: [option] }
  const payload = {
    formatVersion: 1, agencyId: '1', publicationId: '2', contextRevision: 1,
    intakePaused: false, applicationRevision: 2, context, bundles: [],
    contextId: '2', organizationId: '3',
  }
  expect(publication.parse(payload)).toEqual(payload)
  expect(publication.safeParse({ ...payload, applicationRevision: 0 }).success).toBe(false)
  expect(publication.safeParse({ ...payload, context: { ...context, updatedBy: 'Editor' } }).success).toBe(false)
})

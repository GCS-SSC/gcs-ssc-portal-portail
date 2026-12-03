import { expect, test } from 'bun:test'
import { publication, sharedApplications } from '../server/domain/publication'

test('Portal accepts only the linked proponent’s metadata and projects public fields', () => {
  const entry = {
    id: '42', proponentId: '7', sharedAt: '2026-12-03T12:00:00Z',
    status: { label: { en: 'In review', fr: 'En examen' }, colour: 'blue', terminal: false },
  }
  const source = {
    formatVersion: 1, agencyId: '1', publicationId: '2', contextRevision: 1, bundles: [],
    link: { id: '3', revision: 1, contextId: '4', organizationId: '5', proponentId: '7', connectionId: '6', active: true },
    context: {
      kind: 'opportunity', title: { en: 'Opportunity', fr: 'Occasion' }, streamId: '2',
      opensAt: '2025-01-01T00:00:00Z', closesAt: '2030-01-01T00:00:00Z', proponentIds: [],
      nativeApplications: [entry],
    },
  }
  const parsed = publication.parse(source)
  expect(sharedApplications(parsed)).toEqual([{ id: entry.id, sharedAt: entry.sharedAt, status: entry.status }])
  const privateStatus = publication.parse({
    ...source, context: { ...source.context, nativeApplications: [{ ...entry, status: null }] },
  })
  expect(sharedApplications(privateStatus)).toEqual([{ id: entry.id, sharedAt: entry.sharedAt, status: null }])
  for (const invalid of [{ active: false }, { connectionId: null }, { proponentId: '8' }])
    expect(publication.safeParse({ ...source, link: { ...source.link, ...invalid } }).success).toBe(false)
})

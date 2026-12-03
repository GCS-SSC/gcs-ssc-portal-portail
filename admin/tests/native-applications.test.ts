import { expect, test } from 'bun:test'
import { context, contextForPublication, publication } from '../server/domain/publication'

const entry = {
  id: '42', proponentId: '7', sharedAt: '2026-12-03T12:00:00Z',
  status: { label: { en: 'In review', fr: 'En examen' }, colour: 'blue', terminal: false },
}
const opportunity = {
  kind: 'opportunity', title: { en: 'Opportunity', fr: 'Occasion' },
  streamId: '2', opensAt: '2025-01-01T00:00:00Z', closesAt: '2030-01-01T00:00:00Z', proponentIds: [],
}
const mapping = {
  id: '3', revision: 1, contextId: '4', organizationId: '5', proponentId: '7', connectionId: '6', active: true,
}

test('opportunity native applications enforce canonical IDs, UTC dates and bounded public fields', () => {
  expect(context.safeParse({ ...opportunity, nativeApplications: [entry] }).success).toBe(true)
  expect(context.parse({ ...opportunity, nativeApplications: [{ ...entry, status: null }] }))
    .toMatchObject({ nativeApplications: [{ ...entry, status: null }] })
  for (const nativeApplications of [
    [entry, entry],
    [{ ...entry, id: '042' }],
    [{ ...entry, id: '9223372036854775808' }],
    [{ ...entry, proponentId: 7 }],
    [{ ...entry, sharedAt: '2026-12-03T12:00:00+00:00' }],
    [{ ...entry, status: { ...entry.status, colour: 'purple' } }],
    [{ ...entry, status: { ...entry.status, label: { ...entry.status.label, fr: ' '.repeat(255) } } }],
    [{ ...entry, privateNotes: 'Private evidence' }],
    Array.from({ length: 251 }, (_, index) => ({ ...entry, id: String(index + 1) })),
  ]) expect(context.safeParse({ ...opportunity, nativeApplications }).success).toBe(false)
  expect(context.safeParse({ ...opportunity, kind: 'agreement', proponentIds: ['7'], nativeApplications: [entry] }).success).toBe(false)
})

test('publication keeps only shared applications for its active connection and exact linked proponent', () => {
  const source = context.parse({ ...opportunity, nativeApplications: [entry, { ...entry, id: '43', proponentId: '8' }] })
  const base = { formatVersion: 1, agencyId: '1', publicationId: '2', contextRevision: 1, bundles: [] }
  const filtered = contextForPublication(source, mapping)
  expect(filtered).toMatchObject({ nativeApplications: [entry] })
  for (const invalid of [{ ...mapping, connectionId: null }, { ...mapping, active: false }]) {
    expect(contextForPublication(source, invalid)).not.toHaveProperty('nativeApplications')
    expect(publication.safeParse({ ...base, link: invalid, context: filtered }).success).toBe(false)
  }
  expect(publication.safeParse({ ...base, link: mapping, context: source }).success).toBe(false)
})

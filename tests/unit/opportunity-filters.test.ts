import { expect, test } from 'bun:test'
import { catalogueFacts, catalogueGroups, catalogueSearchValues, opportunityFilters } from '../../shared/opportunityFilters'

test('opportunity maximums use inclusive CAD thresholds and render valid checkbox choices', () => {
  const filters = opportunityFilters<number>('en', maximumCents => ({ maximumCents }))
  for (const [cents, value] of [
    [0, 'up-to-50k'], [5000000, 'up-to-50k'], [5000001, '50k-to-100k'],
    [10000000, '50k-to-100k'], [10000001, 'over-100k'],
  ] as const) {
    const groups = catalogueGroups(filters, [cents], () => [value, 'unknown'])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.options).toEqual([{ value, label: expect.any(String) }])
    expect(groups[0]?.selected).toEqual([value])
  }
  expect(catalogueFacts(filters, 5000001, 'en', 5000001)).toEqual([['Maximum funding amount', '$50,000.01']])
})

test('only supplied opportunity options appear and repeated labels share a single choice', () => {
  const option = { id: 'north', title: { en: 'North', fr: 'Nord' } }
  const filters = opportunityFilters<boolean>('fr', present => present ? { regions: [option] } : undefined)
  expect(catalogueGroups(filters, [false], () => [])).toEqual([])
  const groups = catalogueGroups(filters, [true, true, false], () => [])
  expect(groups.map(group => group.label)).toEqual(['Lieu'])
  expect(groups[0]?.options.map(choice => choice.label)).toEqual(['Nord'])
})

test('catalogue search uses only supplied search references, bilingual labels and displayed facts', () => {
  const context = {
    title: { en: 'Workshops', fr: 'Ateliers' },
    information: { summary: { en: 'Training', fr: 'Formation' } },
    businessReference: 'CAA-2026', supportEmail: 'private@example.test',
  }
  const item = { id: '1312', agencyId: '1301', context }
  const facts: [string, string][] = [['ID', 'OP-ABCD']]
  const visible = catalogueSearchValues(item, facts)
  expect(visible).toEqual(expect.arrayContaining(['Workshops', 'Ateliers', 'Training', 'Formation', 'OP-ABCD']))
  expect(visible).not.toContain(context.businessReference)
  expect(visible).not.toContain(context.supportEmail)
  const admin = catalogueSearchValues({ ...item, searchReference: context.businessReference }, facts)
  expect(admin).toContain('CAA-2026')
  expect(admin).not.toContain(context.supportEmail)
})

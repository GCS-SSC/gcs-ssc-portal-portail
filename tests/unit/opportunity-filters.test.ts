import { expect, test } from 'bun:test'
import { catalogueFacts, catalogueGroups, opportunityFilters } from '../../shared/opportunityFilters'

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

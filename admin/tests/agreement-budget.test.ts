import { expect, test } from 'bun:test'
import { agreementBudgetYear, budgetInCents } from '../app/domain/agreement-budget'
import type { FundingRecord } from '../app/domain/agencyFunding'

test('an agreement fiscal year derives eligible combinations and amounts from its selected budget', () => {
  const record = (id: string, kind: FundingRecord['kind'], parentId: string, amountCents: number | null = null): FundingRecord =>
    ({ id, kind, parentId, amountCents, title: { en: id, fr: id } })
  const records = [
    record('501', 'budget', '2001'),
    record('502', 'category', '501'),
    record('503', 'subsection', '502'),
    record('504', 'lineItem', '503', 12525),
    record('505', 'lineItem', '503', 400),
    record('506', 'lineItem', '502', 75),
    record('507', 'category', '999'),
    record('508', 'lineItem', '507', 100000),
  ]
  const year = agreementBudgetYear({ records, budgetId: '501', periodStart: '2026-04', asOf: '2026-12-04T00:00:00Z' })
  expect(year.balance.currency).toBe('CAD')
  expect(year.balance.agreementValue).toBe('130.00')
  expect(year.balance.categories[0]?.subsections.map(item => [item.id, item.allocatedAmount])).toEqual([
    ['section-503', '129.25'], ['section-506', '0.75'],
  ])
  expect(year.lines.find(item => item.lineItemId === 'item-505')?.budgetLineItemId).toBe('505')
  expect(year.lines.some(item => item.subsectionId === 'section-503' && !item.lineItemId)).toBe(false)
  const equivalent = structuredClone(year)
  equivalent.balance.agreementValue = '130'
  equivalent.balance.categories[0]!.subsections[1]!.alreadyClaimed = '0.0'
  expect(budgetInCents(equivalent)).toEqual(budgetInCents(year))
  equivalent.balance.currency = 'USD'
  expect(budgetInCents(equivalent)).not.toEqual(budgetInCents(year))
  equivalent.balance.currency = 'CAD'
  equivalent.balance.categories[0]!.subsections[1]!.allocatedAmount = '0.74'
  expect(budgetInCents(equivalent)).not.toEqual(budgetInCents(year))
  expect(year.balance.agreementValue).toBe('130.00')
})

test('a refreshed year uses the live stream name and current lines while carrying independent balances by ID', () => {
  const input = { budgetId: '401', periodStart: '2026-04', asOf: '2026-12-04T00:00:00Z' }
  const oldTitle = { en: 'Transport', fr: 'Transport' }
  const title = { en: 'Local travel', fr: 'Déplacements locaux' }
  const records: FundingRecord[] = [
    { id: '402', kind: 'streamCategory', parentId: '201', title: oldTitle, amountCents: null },
    { id: '403', kind: 'category', parentId: '401', streamCategoryId: '402', title: oldTitle, amountCents: null },
    { id: '501', kind: 'lineItem', parentId: '403', title: oldTitle, amountCents: 300 },
    { id: '502', kind: 'lineItem', parentId: '403', title: oldTitle, amountCents: 100 },
  ]
  const prior = agreementBudgetYear({ ...input, records })
  prior.balance.alreadyClaimed = '1.75'
  prior.balance.categories[0]!.subsections[1]!.alreadyClaimed = '0.25'
  prior.balance.balanceEnforcement = 'advisory'
  const current = records.filter(item => item.id !== '501').map(item =>
    item.id === '402' ? { ...item, title } : item.id === '502' ? { ...item, amountCents: 12526 } : item)
  const refreshed = agreementBudgetYear({ ...input, records: current, balances: prior.balance })
  expect(refreshed.balance).toEqual({
    ...prior.balance, agreementValue: '125.26',
    categories: [{ id: 'category-403', label: title, subsections: [
      { id: 'section-502', label: oldTitle, allocatedAmount: '125.26', alreadyClaimed: '0.25' },
    ] }],
  })
  expect(refreshed.lines).toEqual([{ categoryId: 'category-403', subsectionId: 'section-502', budgetLineItemId: '502' }])
  expect(prior.balance.categories[0]?.label).toEqual(oldTitle)
  expect(prior.balance.agreementValue).toBe('4.00')
  expect(prior.lines).toHaveLength(2)
})

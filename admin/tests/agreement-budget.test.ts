import { expect, test } from 'bun:test'
import { agreementBudgetYear } from '../app/domain/agreement-budget'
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
  expect(year.balance.agreementValue).toBe('130.00')
  expect(year.balance.categories[0]?.subsections.map(item => [item.id, item.allocatedAmount])).toEqual([
    ['section-503', '129.25'], ['section-506', '0.75'],
  ])
  expect(year.lines.find(item => item.lineItemId === 'item-505')?.budgetLineItemId).toBe('505')
  expect(year.lines.some(item => item.subsectionId === 'section-503' && !item.lineItemId)).toBe(false)
})

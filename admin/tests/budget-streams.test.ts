import { expect, test } from 'bun:test'
import { budgetConfigSchema, defaultGrantConfig, newBudgetRow } from '@gcs-ssc-portal-portail/forms'
import { budgetFields } from '../../shared/forms/vendor/grant-fields'
import type { FundingRecord } from '../app/domain/agencyFunding'
import { budgetStreamOptions } from '../app/domain/budgetStreams'

function record(kind: FundingRecord['kind'], id: string, parentId: string, en = id, fr = id): FundingRecord {
  return { kind, id, parentId, title: { en, fr }, amountCents: kind === 'lineItem' ? 100 : null }
}

const records = [
  record('stream', 'a', 'p'), record('stream', 'b', 'q'), record('stream', 'empty', 'p'),
  record('streamCategory', 'c1', 'a', 'Room hire', 'Salle'),
  record('streamCategory', 'c2', 'b', 'ROOM  HIRE', 'salle'),
  record('streamCategory', 'c3', 'b', 'Room hire', 'Local'),
  record('streamCategory', 'c4', 'empty'),
  record('streamLineItem', 'i1', 'c1', 'Coffee', 'Café'),
  record('streamLineItem', 'i2', 'c2', 'coffee', 'cafe\u0301'),
  record('streamLineItem', 'i3', 'c2', 'Lunch', 'Repas'),
  record('streamLineItem', 'i4', 'c3', 'Coffee', 'Café'),
  record('category', 'agreement-category', 'budget'), record('lineItem', 'line', 'agreement-category'),
]

test('stream selection is optional for manual budgets and must contain distinct catalogue IDs when present', () => {
  const config = defaultGrantConfig('budget')
  expect(budgetConfigSchema.parse(config)).toEqual(config)
  for (const sourceStreamIds of [[], [''], [' '], ['a', 'a']])
    expect(budgetConfigSchema.safeParse({ ...config, sourceStreamIds }).success).toBe(false)
  expect(budgetConfigSchema.safeParse({ ...config, sourceStreamIds: ['201', 'b'] }).success).toBe(true)
})

test('merges bilingual category and line names within their scope and keeps IDs stable', () => {
  const both = budgetStreamOptions(records, ['a', 'b'])
  expect(both).toEqual(budgetStreamOptions([...records].reverse(), ['b', 'a']))
  expect(both?.categories).toHaveLength(2)
  expect(both?.costItems).toHaveLength(3)
  const single = budgetStreamOptions(records, ['a'])
  expect(single?.categories).toHaveLength(1)
  expect(single?.costItems).toHaveLength(1)
  expect(both?.costItems).toContainEqual(single?.costItems[0])
  expect(both?.costItems.filter(item => item.categoryId === single?.categories[0]?.id)).toHaveLength(2)
  expect(budgetConfigSchema.safeParse({ ...defaultGrantConfig('budget'), ...both }).success).toBe(true)
})

test('rejects invalid selections, empty catalogues and over-limit projections', () => {
  for (const ids of [[], ['empty'], ['a', 'missing'], ['a', 'c1'], ['b', 'b']])
    expect(budgetStreamOptions(records, ids)).toBeUndefined()
  const extra = Array.from({ length: 200 }, (_, index) => record('streamLineItem', String(index), 'c1'))
  expect(budgetStreamOptions([...records, ...extra], ['a'])).toBeUndefined()
})

for (const locale of ['en', 'fr'] as const) {
  test(`stream choices distinguish only colliding siblings in ${locale}`, () => {
    const options = budgetStreamOptions([...records, record('streamLineItem', 'i5', 'c1', 'Espresso', 'CAFÉ')], ['a', 'b'])
    const config = budgetConfigSchema.parse({ ...defaultGrantConfig('budget'), ...options, sourceStreamIds: ['a', 'b'] })
    const fields = budgetFields(config, newBudgetRow('r_a', config), locale)
    const labels = fields.find(field => field.path === 'costItemId')?.options
    const expected = locale === 'en'
      ? ['Room hire (Local) / Coffee', 'Room hire (Salle) / Coffee', 'Room hire (Salle) / Espresso', 'Room hire (Salle) / Lunch']
      : ['Local / Café', 'Salle / Café (Coffee)', 'Salle / CAFÉ (Espresso)', 'Salle / Repas']
    expect(labels).toEqual(config.costItems.map((item, index) => ({ value: item.id, label: expected[index] })))
  })
}

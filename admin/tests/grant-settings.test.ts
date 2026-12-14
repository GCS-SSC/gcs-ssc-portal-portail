import { expect, test } from 'bun:test'
import { grantIssues, newActivityRow, newBudgetRow } from '@gcs-ssc-portal-portail/forms'
import { buildQuestion, questionDraft } from '../app/domain/applicationSections'
import { createGrantSettings, grantOption, missingCalculationSource, selectBudgetStreams, switchBudgetSource, validGrantSettings, rowLimit } from '../app/domain/grantSettings'

test('only whole decimal row counts from 1 through 100 are accepted', () => {
  expect(validGrantSettings(null)).toBe(false)
  expect(validGrantSettings(undefined)).toBe(false)
  for (const value of ['', '0', '101', '-1', '1.5', '1e1', ' 2']) {
    const grant = createGrantSettings('activities')
    grant.config.maxRows = rowLimit(value)
    expect(validGrantSettings(grant)).toBe(false)
  }
  for (const value of ['1', '100']) expect(rowLimit(value)).toBe(Number(value))
})

test('a required activity selection needs bilingual options and applicants can submit them', () => {
  const grant = createGrantSettings('activities')
  expect(validGrantSettings(grant)).toBe(true)
  const config = grant.config
  config.bilingual = config.requireOutcomes = config.requireResponsibleParties = true
  expect(validGrantSettings(grant)).toBe(false)
  const outcome = grantOption()
  const party = grantOption()
  expect(outcome.id).not.toBe(party.id)
  config.outcomes.push(outcome)
  config.responsibleParties.push(party)
  outcome.label = { en: 'Access', fr: 'Accès' }
  party.label.en = 'Team'
  expect(validGrantSettings(grant)).toBe(false)
  party.label.fr = 'Équipe'
  expect(validGrantSettings(grant)).toBe(true)
  const row = { ...newActivityRow('r_1'), name: party.label, description: outcome.label, expectedResults: outcome.label,
    startDate: '2027-01-01', endDate: '2027-01-02', outcomeIds: [outcome.id], responsiblePartyIds: [party.id] }
  expect(grantIssues({ ...grant, required: true }, JSON.stringify({ version: 1, rows: [row] }))).toEqual([])
})

test('new budgets require a stream selection before saving', () => {
  const grant = createGrantSettings('budget')
  expect(grant.config.sourceStreamIds).toEqual([])
  expect(grant.config.categories).toEqual([])
  expect(grant.config.costItems).toEqual([])
  expect(validGrantSettings(grant)).toBe(false)
})

test('manual budgets support submission and edits retain links and funding settings', () => {
  const grant = createGrantSettings('budget')
  switchBudgetSource(grant, 'manual')
  expect(validGrantSettings(grant)).toBe(true)
  const config = grant.config
  const item = config.costItems[0]!
  const row = { ...newBudgetRow('r_1', config), costItemId: item.id, subsection: 'A', description: 'Planning', totalCost: '25', programFunding: '20' }
  expect(grantIssues({ ...grant, required: true }, JSON.stringify({ version: 1, rows: [row] }))).toEqual([])
  config.fundingTypes.push({ id: 'local', label: { en: 'Local', fr: 'Local' }, stacking: true, costSharing: false })
  item.calculation = { mode: 'all_other', sourceCategoryId: null, percentage: 15, allowOverride: true }
  item.label.fr = 'Planification'
  expect(validGrantSettings(grant)).toBe(true)
  const original = buildQuestion({ ...questionDraft(), kind: 'budget', optional: 'no', grant,
    label: { en: 'Budget', fr: 'Budget' } }, 'budget')
  if (original?.type !== 'budget') throw new Error('Expected a saved budget')
  const edit = questionDraft(original)
  if (edit.grant?.type !== 'budget') throw new Error('Expected budget settings')
  edit.grant.config.costItems[0]!.label.fr = 'Coordination'
  const updated = buildQuestion(edit, original.id, original)
  expect(updated).toEqual({ ...original, config: { ...config, costItems: [{ ...item, label: { ...item.label, fr: 'Coordination' } }] } })
  expect(original.config.costItems[0]!.label.fr).toBe('Planification')
  for (const key of ['categories', 'costItems', 'fiscalYears', 'currencies'] as const) {
    const draft = createGrantSettings('budget')
    switchBudgetSource(draft, 'manual')
    draft.config[key].splice(0)
    expect(validGrantSettings(draft)).toBe(false)
  }
})

test('switching cost sources preserves manual edits, selected streams and independent budget settings', () => {
  const grant = createGrantSettings('budget')
  const config = grant.config
  switchBudgetSource(grant, 'manual')
  config.categories[0]!.label.en = 'Travel'
  config.costItems[0]!.label.en = 'Lodging'
  config.fiscalYears[0]!.label.en = 'First year'
  config.fundingTypes.push({ id: 'other', label: { en: 'Local', fr: 'Local' }, stacking: true, costSharing: true })
  config.currencies = ['CAD']
  const manual = structuredClone(config)
  switchBudgetSource(grant, 'streams')
  const title = { en: 'Equipment', fr: 'Matériel' }
  const records = [
    { id: 'a', parentId: 'program', kind: 'stream', title, amountCents: null },
    { id: 'b', parentId: 'program', kind: 'stream', title, amountCents: null },
    { id: 'group', parentId: 'a', kind: 'streamCategory', title, amountCents: null },
    { id: 'cost', parentId: 'group', kind: 'streamLineItem', title: { en: 'Tools', fr: 'Outils' }, amountCents: null },
  ] as const
  selectBudgetStreams(config, [...records], ['a', 'b'])
  expect(validGrantSettings(grant)).toBe(true)
  config.costItems[0]!.costSharingRatio = 25
  const stream = structuredClone(config)
  expect(stream.costItems.map(item => item.label.fr)).toEqual(['Outils'])
  switchBudgetSource(grant, 'manual')
  expect(config).toEqual(manual)
  expect(config).not.toHaveProperty('sourceStreamIds')
  switchBudgetSource(grant, 'streams')
  expect(config).toEqual(stream)
  const question = buildQuestion({ ...questionDraft(), label: title, kind: 'budget', optional: 'no', grant }, 'expenses')
  if (question?.type !== 'budget') throw new Error('Expected a saved stream budget')
  expect(questionDraft(question).grant).toEqual({ type: 'budget', config: stream })
  const edit = questionDraft(question)
  if (edit.grant?.type !== 'budget') throw new Error('Expected budget settings')
  const initial = JSON.stringify(edit)
  selectBudgetStreams(edit.grant.config, [...records], ['a', 'b'])
  expect(JSON.stringify(edit)).toBe(initial)
  selectBudgetStreams(config, [...records], ['missing'])
  expect(validGrantSettings(grant)).toBe(false)
  expect(config.costItems).toEqual([])
  expect(question.config).toEqual(stream)
})

test('a question edit restores financial settings across temporary stream selections and saves only active costs', () => {
  const title = { en: 'Budget', fr: 'Budget' }
  const records = ['base', 'fee', 'extra'].flatMap(id => [
    { id, kind: 'stream' as const, parentId: 'program', title, amountCents: null },
    { id: id + '_group', kind: 'streamCategory' as const, parentId: id, title: { en: id, fr: id }, amountCents: null },
    ...Array.from({ length: id === 'extra' ? 199 : 1 }, (_, index) => ({
      id: id + index, kind: 'streamLineItem' as const, parentId: id + '_group',
      title: { en: id + index, fr: id + index }, amountCents: null,
    })),
  ])
  const grant = createGrantSettings('budget')
  const both = ['base', 'fee']
  selectBudgetStreams(grant.config, records, both)
  const fee = grant.config.costItems[1]!
  fee.calculation = { mode: 'category', sourceCategoryId: grant.config.categories[0]!.id, percentage: 25, allowOverride: true }
  fee.costSharingRatio = 42.5
  const original = buildQuestion({ ...questionDraft(), label: title, kind: 'budget', optional: 'no', grant }, 'expenses')
  if (original?.type !== 'budget') throw new Error('Expected budget')
  const edit = questionDraft(original)
  if (edit.grant?.type !== 'budget') throw new Error('Expected budget settings')
  const budget = edit.grant
  const select = (ids: string[]) => selectBudgetStreams(budget.config, records, ids)
  for (const ids of [['base'], [], [...both, 'extra']]) {
    select(ids)
    if (ids.length !== 1) expect(validGrantSettings(budget)).toBe(false)
    switchBudgetSource(budget, 'manual')
    switchBudgetSource(budget, 'streams')
    select(ids)
    select(both)
    expect(buildQuestion(edit, original.id, original)).toEqual(original)
  }
  select(['fee'])
  expect(missingCalculationSource(budget.config)).toBe(true)
  expect(buildQuestion(edit, original.id, original)).toBeUndefined()
  select(both)
  expect(missingCalculationSource(budget.config)).toBe(false)
  expect(budget.config.costItems[1]).toEqual(fee)
  select(['base'])
  const saved = buildQuestion(edit, original.id, original)
  if (saved?.type !== 'budget') throw new Error('Expected budget')
  expect(saved.config.costItems).toEqual([grant.config.costItems[0]!])
  const reopened = questionDraft(saved).grant
  if (reopened?.type !== 'budget') throw new Error('Expected budget settings')
  selectBudgetStreams(reopened.config, records, both)
  expect(reopened.config.costItems[1]?.calculation.mode).toBe('manual')
  expect(reopened.config.costItems[1]?.costSharingRatio).toBeUndefined()
})

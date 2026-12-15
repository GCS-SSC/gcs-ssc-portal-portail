import { expect, test } from 'bun:test'
import type { FundingRecord, SaveFunding } from '../app/domain/agencyFunding'
import { fundingCatalogueWrite } from '../app/domain/agencyFunding'
import { fundingSave } from '../app/domain/fundingSave'
import { manualFundingRecords } from './fixtures/agencyFunding'

function source(records: FundingRecord[] = []) {
  let nextId = 2000
  return {
    expectedRevision: 0,
    loadRecords: async () => records,
    allocateId: async () => String(++nextId),
  }
}

function program(): SaveFunding {
  return {
    agencyId: '1200', id: null, kind: 'program', parentId: null,
    fields: {
      title: { en: 'Housing', fr: 'Logement' }, amountCents: null,
      description: { en: 'Safe housing', fr: 'Logement sûr' },
    },
  }
}

test('a retry keeps the original program, descriptions and revision even if the draft changes later', async () => {
  const input = program()
  const save = fundingSave(input)
  const options = source()
  const first = await save.prepare(options)
  input.fields.title.en = 'Edited'
  input.fields.description!.fr = 'Modification'
  const retry = await save.prepare({ ...options, expectedRevision: 1, loadRecords: async () => first.body.records })
  expect(retry).toEqual({ id: '2001', body: { expectedRevision: 0, records: [
    { ...program().fields, id: '2001', kind: 'program', parentId: null },
  ] } })
  const next = await fundingSave(input).prepare(options)
  expect(next.id).toBe('2002')
  expect(next.body.records[0]?.title.en).toBe('Edited')
})

test('retrying the first line preserves both IDs and later lines reuse its allocation group', async () => {
  const records = manualFundingRecords.filter(item => !['category', 'subsection', 'lineItem'].includes(item.kind))
  const streamCategory = records.find(item => item.kind === 'streamCategory')!
  const budget = records.find(item => item.kind === 'budget')!
  const line: SaveFunding = {
    agencyId: '1200', id: null, kind: 'lineItem', parentId: streamCategory.id,
    budgetCategory: { budgetId: budget.id, streamCategoryId: streamCategory.id },
    fields: { title: { en: 'Desk', fr: 'Bureau' }, amountCents: 0 },
  }
  const save = fundingSave(line)
  const options = source(records)
  const first = await save.prepare(options)
  expect(fundingCatalogueWrite.parse(first.body).records.slice(-2)).toEqual([
    { id: '2001', kind: 'category', parentId: budget.id, streamCategoryId: streamCategory.id, title: streamCategory.title, amountCents: null },
    { id: '2002', kind: 'lineItem', parentId: '2001', ...line.fields },
  ])
  const updated = { ...options, expectedRevision: 1, loadRecords: async () => first.body.records }
  expect(await save.prepare(updated)).toEqual(first)
  const another = await fundingSave(line).prepare(updated)
  expect(another.id).toBe('2003')
  expect(another.body.records.filter(item => item.kind === 'category')).toHaveLength(1)
  expect(another.body.records.at(-1)?.parentId).toBe('2001')
})

test('failed preparation can be retried and editing a saved record retains its ID', async () => {
  const options = source()
  const save = fundingSave(program())
  await expect(save.prepare({ ...options, allocateId: async () => { throw new Error('unavailable') } })).rejects.toThrow('unavailable')
  expect(save.recordId).toBeUndefined()
  const { id, body } = await save.prepare(options)
  expect(save.recordId).toBe(id)
  const edit = program()
  edit.id = id
  edit.fields.title.fr = 'Maisons'
  const changed = await fundingSave(edit).prepare({ ...options, expectedRevision: 1, loadRecords: async () => body.records })
  expect(changed.body).toEqual({ expectedRevision: 1, records: [{ ...body.records[0], title: edit.fields.title }] })
  expect(await options.allocateId()).toBe('2002')
})

for (const kind of ['lineItem', 'streamCategory', 'streamLineItem'] as const) {
  test('editing a deleted ' + kind + ' conflicts without preparing an unchanged catalogue', async () => {
    const target = manualFundingRecords.find(item => item.kind === kind)!
    const options = source(manualFundingRecords.filter(item => item.id !== target.id && item.parentId !== target.id))
    const edit = fundingSave({
      agencyId: '1200', kind, id: target.id, parentId: target.parentId,
      fields: { title: { en: 'New name', fr: 'Nouveau nom' }, amountCents: target.amountCents },
    })
    await expect(edit.prepare(options)).rejects.toMatchObject({ status: 409 })
    expect(edit.recordId).toBeUndefined()
    expect(await options.allocateId()).toBe('2001')
  })
}

test('a budget assignment pins the reviewed fiscal definition through preparation and retry', async () => {
  const year = { year: 2028, label: '2028–29', periodStart: '2028-04' }
  const reviewed = { ...year }
  const budget = manualFundingRecords.find(item => item.kind === 'budget')!
  const save = fundingSave({
    agencyId: '1200', id: budget.id, kind: 'budget', parentId: budget.parentId,
    fiscalYear: year, fields: { title: budget.title, amountCents: null },
  })
  year.periodStart = '2028-07'
  const prepared = await save.prepare(source(manualFundingRecords))
  const command = fundingCatalogueWrite.parse(prepared.body)
  expect(command.expectedFiscalYears).toEqual([reviewed])
  expect(command.records.find(item => item.id === budget.id)).toEqual({ ...budget, fiscalYear: reviewed.year })
  expect(await save.prepare(source())).toEqual(prepared)
  for (const invalid of [[reviewed, reviewed], [{ ...reviewed, periodStart: '2029-01' }], [2028]]) {
    expect(fundingCatalogueWrite.safeParse({ ...command, expectedFiscalYears: invalid }).success).toBe(false)
  }
})

test('a budget cannot take a year already assigned on the same agreement', async () => {
  const budget = manualFundingRecords.find(item => item.kind === 'budget')!
  const year = { year: 2028, label: '2028–29', periodStart: '2028-04' }
  const draft: SaveFunding = {
    agencyId: '1200', id: null, kind: 'budget', parentId: budget.parentId,
    fiscalYear: year, fields: { title: budget.title, amountCents: null },
  }
  await expect(fundingSave(draft).prepare(source([{ ...budget, fiscalYear: year.year }]))).rejects.toMatchObject({ status: 409 })
  const other = { ...budget, parentId: '1342', fiscalYear: year.year }
  expect((await fundingSave(draft).prepare(source([other]))).body.records).toHaveLength(2)
})

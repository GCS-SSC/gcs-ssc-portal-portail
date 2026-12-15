import { expect, test } from 'bun:test'
import { secondaryFundingRecords, manualFundingRecords } from './fixtures/agencyFunding'
import { fundingCatalogue, fundingCatalogueView, fundingCatalogueWrite, isAgreementOutcome, opportunityOption, parseFundingAmount } from '../app/domain/agencyFunding'
import { sharedOpportunityWrite } from '../app/domain/production'
import { agencyFiscalYear, fiscalRange, fiscalYearAssigned } from '../app/domain/agencyFiscalYears'
import { fundingFolderFilters } from '../server/domain/funding-browse'

test('stream catalogue validates page and search without a program filter', () => {
  expect(fundingFolderFilters.parse({ q: ' Volet ', page: '2' }))
    .toEqual({ q: 'Volet', page: 2 })
  expect(fundingFolderFilters.safeParse({ page: '0' }).success).toBe(false)
  expect(fundingFolderFilters.safeParse({ group: '1301' }).success).toBe(false)
})

test('both fictional catalogues keep agreements under streams independently of opportunities', () => {
  for (const records of [manualFundingRecords, secondaryFundingRecords]) {
    const snapshot = fundingCatalogue.parse({ revision: 1, records })
    const agreement = snapshot.records.find(item => item.kind === 'agreement')
    expect(agreement?.parentId).toBe(records.find(item => item.kind === 'stream')?.id)
  }
})

test('funding snapshots reject broken financial ancestry and keep zero amounts', () => {
  const missingParent = manualFundingRecords.filter(item => item.kind !== 'subsection')
  const zeroAmount = manualFundingRecords.map(item => item.kind === 'lineItem' ? { ...item, amountCents: 0 } : item)
  expect(fundingCatalogue.safeParse({ revision: 1, records: missingParent }).success).toBe(false)
  const snapshot = fundingCatalogue.parse({ revision: 1, records: zeroAmount })
  expect(snapshot.records.find(item => item.kind === 'lineItem')?.amountCents).toBe(0)
})

test('budget input preserves cents in English and French', () => {
  expect(parseFundingAmount('18500.01')).toBe(1_850_001)
  expect(parseFundingAmount('18500,01')).toBe(1_850_001)
  expect(parseFundingAmount('0')).toBe(0)
  for (const invalid of ['', '-1', '1.001', '10000000', '1e2']) {
    expect(parseFundingAmount(invalid)).toBeNull()
  }
})

test('activity corrections offer only outcomes attached to the selected agreement’s stream', () => {
  const agreement = manualFundingRecords.find(item => item.kind === 'agreement')!
  const outcome = manualFundingRecords.find(item => item.kind === 'outcome')!
  const alternate = { ...outcome, id: 'alternate' }
  const candidates = [...manualFundingRecords, ...secondaryFundingRecords, alternate]
  expect(candidates.filter(item => isAgreementOutcome(agreement, item))).toEqual([outcome, alternate])
  expect(isAgreementOutcome(outcome, alternate)).toBe(false)
  expect(isAgreementOutcome(undefined, outcome)).toBe(false)
  expect(isAgreementOutcome(agreement, undefined)).toBe(false)
})

test('agreement activities require an outcome from the agreement stream', () => {
  const activity = manualFundingRecords.find(item => item.kind === 'activity')!
  const outcome = manualFundingRecords.find(item => item.kind === 'outcome')!
  const records = [...manualFundingRecords, {
    ...outcome, id: 'other-outcome', parentId: 'other-stream',
  }, {
    ...manualFundingRecords.find(item => item.kind === 'stream')!, id: 'other-stream',
  }]
  const valid = (outcomeId: string) => fundingCatalogue.safeParse({
    revision: 1,
    records: records.map(item => item.id === activity.id ? { ...item, outcomeId } : item),
  }).success
  expect(valid(outcome.id)).toBe(true)
  expect(valid('other-outcome')).toBe(false)
  expect(valid('missing-outcome')).toBe(false)
})

test('catalogue snapshots and writes require bilingual program descriptions', () => {
  const records = manualFundingRecords.map(item => item.kind === 'program' ? { ...item, description: undefined } : item)
  expect(fundingCatalogueWrite.safeParse({ expectedRevision: 0, records }).success).toBe(false)
  expect(fundingCatalogue.safeParse({ revision: 1, records }).success).toBe(false)
  expect(fundingCatalogueWrite.safeParse({ expectedRevision: 0, records: manualFundingRecords }).success).toBe(true)
})

test('manual catalogue browse exposes required ancestors and the selected agreement’s budget lines', () => {
  const snapshot = fundingCatalogue.parse({ revision: 1, records: manualFundingRecords })
  const program = snapshot.records.find(item => item.kind === 'program')!
  const stream = snapshot.records.find(item => item.kind === 'stream')!
  const agreement = snapshot.records.find(item => item.kind === 'agreement')!
  const activity = snapshot.records.find(item => item.kind === 'activity')!
  const outcome = snapshot.records.find(item => item.id === activity.outcomeId)!
  expect(fundingCatalogueView(snapshot, undefined).records).toEqual([program])
  expect(fundingCatalogueView(snapshot, 'unavailable').records).toEqual([])
  expect(fundingCatalogueView(snapshot, program.id).records).toEqual([program, stream])
  const streamView = fundingCatalogueView(snapshot, stream.id).records
  expect(streamView).toContainEqual(agreement)
  expect(streamView).not.toContainEqual(activity)
  const budgetLines = snapshot.records.filter(item => item.kind === 'lineItem' || item.kind === 'subsection')
  const agreementView = fundingCatalogueView(snapshot, agreement.id).records
  expect(budgetLines).toHaveLength(2)
  expect(agreementView).toEqual(expect.arrayContaining(budgetLines))
  expect(streamView).not.toEqual(expect.arrayContaining(budgetLines))
  expect(agreementView).toEqual(expect.arrayContaining([activity, outcome]))
  expect(streamView).toContainEqual(outcome)
})

test('only implemented manual pages can be opened as funding records', () => {
  const snapshot = fundingCatalogue.parse({ revision: 1, records: manualFundingRecords })
  for (const item of snapshot.records) {
    const view = fundingCatalogueView(snapshot, item.id)
    if (['program', 'stream', 'agreement'].includes(item.kind)) expect(view.records).toContainEqual(item)
    else expect(view.records).toEqual([])
  }
})

test('a fiscal year can appear at most once per agreement and only on a budget', () => {
  const records = manualFundingRecords.map(item => item.kind === 'budget' ? { ...item, fiscalYear: 2026 } : item)
  const budget = records.find(item => item.kind === 'budget')!
  const write = (items: typeof records) => fundingCatalogueWrite.safeParse({ expectedRevision: 0, records: items }).success
  expect(write([...records, { ...budget, id: '2001' }])).toBe(false)
  expect(write([...records, { ...budget, id: '2001', fiscalYear: 2027 }])).toBe(true)
  expect(write(records.map(item => item.kind === 'agreement' ? { ...item, fiscalYear: 2026 } : item))).toBe(false)
  const agreement = records.find(item => item.kind === 'agreement')!
  expect(write([...records, { ...agreement, id: '2002' }, { ...budget, id: '2001', parentId: '2002' }])).toBe(true)
})

test('agency fiscal years require a valid start month in the labelled starting year', () => {
  const year = { year: 2026, label: ' 2026–27 ', periodStart: '2026-04' }
  expect(agencyFiscalYear.parse(year).label).toBe('2026–27')
  for (const periodStart of ['2026-13', '2026-4', '2026-04-01', '2027-04']) {
    expect(agencyFiscalYear.safeParse({ ...year, periodStart }).success).toBe(false)
  }
})

test('the budget choice shows the actual twelve reporting months in both languages', () => {
  expect(fiscalRange('2028-04', 'en')).toMatch(/April 2028.*March 2029/)
  expect(fiscalRange('2028-07', 'fr')).toMatch(/juillet 2028.*juin 2029/)
})

test('budget allocation groups use one cost category from the agreement stream', () => {
  const category = manualFundingRecords.find(item => item.kind === 'category')!
  const stream = manualFundingRecords.find(item => item.kind === 'stream')!
  const source = manualFundingRecords.find(item => item.kind === 'streamCategory')!
  const records = manualFundingRecords.map(item => item.id === category.id ? { ...item, streamCategoryId: source.id } : item)
  const snapshot = fundingCatalogue.parse({ revision: 1, records })
  expect(fundingCatalogueView(snapshot, category.id).records).toEqual([])
  expect(fundingCatalogueView(snapshot, records.find(item => item.kind === 'agreement')!.id).records).toContainEqual(source)
  expect(fundingCatalogueView(snapshot, stream.id).budgetedCategoryIds).toEqual([source.id])
  const otherStream = { ...stream, id: '9022' }
  const otherStreamRecords = [...records.map(item => item.id === source.id ? { ...item, parentId: otherStream.id } : item), otherStream]
  expect(fundingCatalogue.safeParse({
    ...snapshot, records: otherStreamRecords.map(item => item.id === category.id ? category : item),
  }).success).toBe(true)
  expect(fundingCatalogue.safeParse({ ...snapshot, records: otherStreamRecords }).success).toBe(false)
  expect(fundingCatalogue.safeParse({ ...snapshot, records: [...records, { ...category, id: '9021', streamCategoryId: source.id }] }).success).toBe(false)
})

test('only a budget assigned to the selected year prevents its removal', () => {
  const records = manualFundingRecords.map(item => item.kind === 'budget' ? { ...item, fiscalYear: 2026 } : item)
  expect(fiscalYearAssigned(records, 2026)).toBe(true)
  expect(fiscalYearAssigned(records, 2027)).toBe(false)
  expect(fiscalYearAssigned([], 2026)).toBe(false)
})

test('cost categories and their lines belong to the stream and have no standalone view', () => {
  const snapshot = fundingCatalogue.parse({ revision: 1, records: manualFundingRecords })
  const category = snapshot.records.find(item => item.kind === 'streamCategory')!
  const line = snapshot.records.find(item => item.kind === 'streamLineItem')!
  const stream = snapshot.records.find(item => item.kind === 'stream')!
  snapshot.records.push({ ...stream, id: '9010' }, { ...category, id: '9011', parentId: '9010' },
    { ...line, id: '9012', parentId: '9011' })
  const view = fundingCatalogueView(snapshot, stream.id)
  expect(view.records).toContainEqual(line)
  expect(view.records.some(item => item.id === '9012')).toBe(false)
  expect(fundingCatalogueView(snapshot, category.id).records).toEqual([])
  expect(fundingCatalogueView(snapshot, line.id).records).toEqual([])
  expect(fundingCatalogueWrite.safeParse({
    expectedRevision: 1, records: snapshot.records.filter(item => item.id !== category.id),
  }).success).toBe(false)
})

test('the manual catalogue rejects opportunity records and publication data', () => {
  const stream = manualFundingRecords.find(item => item.kind === 'stream')!
  const opportunity = {
    id: '1312', kind: 'opportunity', title: stream.title, parentId: null, amountCents: null, streamIds: [stream.id],
  }
  const records = [...manualFundingRecords, opportunity]
  expect(fundingCatalogue.safeParse({ revision: 1, records }).success).toBe(false)
  expect(fundingCatalogueWrite.safeParse({ expectedRevision: 1, records }).success).toBe(false)
  expect(fundingCatalogueWrite.safeParse({
    expectedRevision: 1, records: manualFundingRecords, publishedOpportunityId: opportunity.id, publishedOpportunitySequence: 1,
  }).success).toBe(false)
  for (const field of [
    { streamIds: [stream.id] }, { information: { maximumCents: 0 } },
    { window: { opensAt: '2030-01-01T00:00:00Z', closesAt: '2030-02-01T00:00:00Z' } },
  ]) {
    const mixed = manualFundingRecords.map(item => item.id === stream.id ? { ...item, ...field } : item)
    expect(fundingCatalogueWrite.safeParse({ expectedRevision: 1, records: mixed }).success).toBe(false)
  }
})

test('shared opportunities accept bilingual filter metadata and preserve the maximum in cents', async () => {
  const option = await opportunityOption({ en: 'Local groups', fr: 'Groupes locaux' })
  expect((await opportunityOption({ en: ' local  GROUPS ', fr: 'Groupes locaux' })).id).toBe(option.id)
  expect((await opportunityOption({ en: 'Local groups', fr: 'Autres groupes' })).id).not.toBe(option.id)
  const information = { applicants: [option], regions: [option], funderId: '1301', maximumCents: 5_000_001 }
  const input = (value: unknown) => ({
    businessReference: 'A', supportEmail: 'help@example.org', id: '1312', expectedRevision: 1, title: option.title, streamIds: ['1307'], information: value,
  })
  expect(sharedOpportunityWrite.parse(input(information)).information).toEqual(information)
  for (const invalid of [
    { maximumCents: -1 }, { maximumCents: 0.1 }, { maximumCents: 1_000_000_000 },
    { funder: { ...option, title: { en: 'Test', fr: ' ' } } },
    { applicants: [option, option] }, { regions: [option, { ...option, id: 'b'.repeat(32) }] },
    { applicants: Array.from({ length: 51 }, (_, index) => ({
      id: index.toString(16).padStart(32, '0'), title: { en: String(index), fr: String(index) },
    })) },
  ]) expect(sharedOpportunityWrite.safeParse(input(invalid)).success).toBe(false)
})

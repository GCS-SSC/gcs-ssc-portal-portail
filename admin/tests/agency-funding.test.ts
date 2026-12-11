import { expect, test } from 'bun:test'
import { extensionFundingRecords, manualFundingRecords } from '../app/data/agencyFunding'
import { fundingCatalogue, fundingCatalogueView, fundingCatalogueWrite, fundingStorageSchema, parseFundingAmount } from '../app/domain/agencyFunding'
import { fundingFolderFilters } from '../server/domain/funding-browse'

test('stream catalogue validates page, search and program scope', () => {
  expect(fundingFolderFilters.parse({ group: 'program-1301', q: ' Volet ', page: '2' }))
    .toEqual({ group: 'program-1301', q: 'Volet', page: 2 })
  expect(fundingFolderFilters.safeParse({ page: '0' }).success).toBe(false)
  expect(fundingFolderFilters.safeParse({ group: '1301' }).success).toBe(false)
})

test('both fictional catalogues keep agreements under streams independently of opportunities', () => {
  for (const [agencyId, records] of [
    ['801', manualFundingRecords],
    ['802', extensionFundingRecords],
  ] as const) {
    const withoutOpportunity = records.filter(item => item.kind !== 'opportunity')
    expect(fundingStorageSchema.safeParse({ version: 1, agencies: { [agencyId]: withoutOpportunity } }).success).toBe(true)
    const agreement = withoutOpportunity.find(item => item.kind === 'agreement')
    expect(agreement?.parentId).toBe(records.find(item => item.kind === 'stream')?.id)
  }
})

test('funding storage rejects broken financial ancestry and keeps zero amounts', () => {
  const envelope = (records: typeof manualFundingRecords) => ({
    version: 1, agencies: { '801': records },
  })
  const missingParent = manualFundingRecords.filter(item => item.kind !== 'subsection')
  const zeroAmount = manualFundingRecords.map(item => item.kind === 'lineItem' ? { ...item, amountCents: 0 } : item)
  expect(fundingStorageSchema.safeParse(envelope(missingParent)).success).toBe(false)
  expect(fundingStorageSchema.safeParse(envelope(zeroAmount)).success).toBe(true)
})

test('budget input preserves cents in English and French', () => {
  expect(parseFundingAmount('18500.01')).toBe(1_850_001)
  expect(parseFundingAmount('18500,01')).toBe(1_850_001)
  expect(parseFundingAmount('0')).toBe(0)
  for (const invalid of ['', '-1', '1.001', '10000000', '1e2']) {
    expect(parseFundingAmount(invalid)).toBeNull()
  }
})

test('agreement activities require an outcome from the agreement stream', () => {
  const activity = manualFundingRecords.find(item => item.kind === 'activity')!
  const outcome = manualFundingRecords.find(item => item.kind === 'outcome')!
  const records = [...manualFundingRecords, {
    ...outcome, id: 'other-outcome', parentId: 'other-stream',
  }, {
    ...manualFundingRecords.find(item => item.kind === 'stream')!, id: 'other-stream',
  }]
  const valid = (outcomeId: string) => fundingStorageSchema.safeParse({
    version: 1, agencies: { '801': records.map(item => item.id === activity.id ? { ...item, outcomeId } : item) },
  }).success
  expect(valid(outcome.id)).toBe(true)
  expect(valid('other-outcome')).toBe(false)
  expect(valid('missing-outcome')).toBe(false)
})

test('production catalogue requires bilingual program descriptions and preserves the demo recovery contract', () => {
  const records = manualFundingRecords.map(item => item.kind === 'program' ? { ...item, description: undefined } : item)
  expect(fundingCatalogueWrite.safeParse({ expectedRevision: 0, records }).success).toBe(false)
  expect(fundingStorageSchema.safeParse({ version: 1, agencies: { '801': records } }).success).toBe(true)
  expect(fundingCatalogueWrite.safeParse({ expectedRevision: 0, records: manualFundingRecords }).success).toBe(true)
})

test('manual catalogue browse exposes programs, immediate children and required ancestors', () => {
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
  expect(fundingCatalogueView(snapshot, activity.id).records).toEqual(expect.arrayContaining([program, stream, agreement, activity, outcome]))
})

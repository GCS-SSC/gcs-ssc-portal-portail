import { expect, test } from 'bun:test'
import { displayRecordId, readRouteId } from 'portal-portail-record-ids'
import { secondaryFundingRecords, manualFundingRecords } from './fixtures/agencyFunding'

test('seeded Administration records have four-character Sqid bodies', () => {
  const records = [...manualFundingRecords, ...secondaryFundingRecords]
  const ids = records.map(record => displayRecordId('record', record.id))
  expect(new Set(ids).size).toBe(records.length)
  expect(ids.every(id => /^[A-Z]-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(id))).toBe(true)
  expect(ids.map(id => readRouteId('record', id))).toEqual(records.map(record => record.id))
})

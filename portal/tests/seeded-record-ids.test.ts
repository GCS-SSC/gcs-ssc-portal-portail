import { expect, test } from 'bun:test'
import { displayRecordId, readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { agreements } from '../app/fixtures/agreements'
import { designedAgreementFormId, designedAgreementId } from '../app/fixtures/designed-forms'
import { fundingOpportunities } from '../app/fixtures/funding'
import { linkedClaims } from '../app/preview/claim'
import { forecastRecords } from '../app/preview/forecast'

test('seeded Portal records use short, unique Sqids for browse and resume links', () => {
  const groups = [
    ['agreement', agreements.map(row => row.id)],
    ['form', [designedAgreementFormId]],
    ['opportunity', fundingOpportunities.map(row => row.id)],
    ['claim', Object.values(linkedClaims).map(row => row.id)],
    ['forecast', Object.values(forecastRecords).map(row => row.id)]
  ] as const
  expect(agreements.some(row => row.id === designedAgreementId)).toBe(true)
  for (const [kind, values] of groups) {
    const encoded = values.map(value => displayRecordId(kind, value))
    expect(new Set(encoded).size).toBe(encoded.length)
    expect(encoded.every(value => /^[A-Z]-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(value))).toBe(true)
    expect(encoded.map(value => readRouteId(kind, value))).toEqual(values)
  }
})

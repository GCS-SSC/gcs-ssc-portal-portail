import { expect, test } from 'bun:test'
import { displayRecordId, readRouteId } from 'portal-portail-record-ids'
import { submissionRecordKind } from '../app/domain/applicant-business'

test('Portal browse and resume links require a short reference of the expected kind', () => {
  const ids = ['101', '102']
  for (const kind of ['agreement', 'form', 'opportunity', 'draft', 'claim', 'forecast', 'submission'] as const) {
    const encoded = ids.map(value => displayRecordId(kind, value))
    expect(new Set(encoded).size).toBe(ids.length)
    expect(encoded.every(value => /^[A-Z]-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(value))).toBe(true)
    expect(encoded.map(value => readRouteId(kind, value))).toEqual(ids)
    expect(readRouteId(kind, '101')).toBe('')
    expect(readRouteId(kind, displayRecordId('organization', '101'))).toBe('')
  }
})

test('receipt references match the submission subject', () => {
  expect(submissionRecordKind('application')).toBe('submission')
  expect(submissionRecordKind('agreement')).toBe('submission')
  expect(submissionRecordKind('claim')).toBe('claim')
  expect(submissionRecordKind('forecast')).toBe('forecast')
})

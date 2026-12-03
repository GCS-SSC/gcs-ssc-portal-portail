import { expect, test } from 'bun:test'
import { submissionStatus } from '../app/domain/submission-status'

test('staff and the extension supply two labels, an allowed colour and an explicit terminal flag', () => {
  const status = { label: { en: ' Reviewed ', fr: ' Examiné ' }, colour: 'green', terminal: false }
  expect(submissionStatus.parse(status)).toEqual({
    label: { en: 'Reviewed', fr: 'Examiné' }, colour: 'green', terminal: false,
  })
  expect(submissionStatus.safeParse({ ...status, label: { en: 'Reviewed' } }).success).toBe(false)
  expect(submissionStatus.safeParse({ ...status, label: { ...status.label, fr: ' ' } }).success).toBe(false)
  expect(submissionStatus.safeParse({ ...status, colour: '#009900' }).success).toBe(false)
  expect(submissionStatus.safeParse({ ...status, terminal: undefined }).success).toBe(false)
})

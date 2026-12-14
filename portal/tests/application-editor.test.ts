import { expect, test } from 'bun:test'
import { applicationChecksComplete } from '../../shared/applicationChecks'
import { applicationAmount, applicationDetails, initialChecks } from '../app/domain/application-editor'

test('only Yes prepares a new application with the organization name and no confirmation', () => {
  expect(initialChecks(undefined, 'Library')).toBeUndefined()
  expect(initialChecks(false, 'Library')).toBeUndefined()
  expect(initialChecks(true, 'Library')).toEqual({ eligible: true, legalName: 'Library' })
})

test('organization corrections require renewed confirmation while spending changes preserve it', () => {
  const saved = { eligible: true, legalName: 'Library', confirmed: true, amountCents: 123 }
  expect(applicationDetails(saved, 'legalName', 'Library Society')).toEqual({ ...saved, legalName: 'Library Society', confirmed: false })
  expect(applicationDetails(saved, 'spendingLocation', 'Ottawa')).toEqual({ ...saved, spendingLocation: 'Ottawa' })
})

test('blank drafts, exact cents and invalid amounts are distinct', () => {
  expect(applicationAmount('')).toBeUndefined()
  expect(applicationAmount('1.01')).toBe(101)
  expect(applicationAmount('0')).toBe(0)
  for (const input of ['-0.01', '1.234', 'invalid-cad:abc', '999999999999999999']) expect(applicationAmount(input)).toBeNull()
})

test('check completion accepts the exact published endpoints and blocks review after an eligibility change', () => {
  const checks = { eligible: true, legalName: 'Society', organizationType: 'Cooperative', registeredAddress: '12 Sample Road', spendingLocation: 'Ottawa', confirmed: true }
  const range = { minimumCents: 199, maximumCents: 201 }
  for (const amountCents of [198, 199, 200, 201, 202]) {
    expect(applicationChecksComplete({ ...checks, amountCents }, range)).toBe(amountCents >= 199 && amountCents <= 201)
  }
  expect(applicationChecksComplete({ ...checks, amountCents: 200, eligible: false }, range)).toBe(false)
  expect(applicationChecksComplete({ ...checks, amountCents: 200, spendingLocation: ' ' }, range)).toBe(false)
})

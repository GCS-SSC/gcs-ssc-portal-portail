import { expect, test } from 'bun:test'
import { listingAmounts } from '../app/domain/opportunity-listing'
import { isOpportunityOpen, opportunityDate, opportunityState, opportunityStatus } from '../../shared/opportunityFilters'

const schedule = { opensAt: '2026-12-14T14:30:00.500Z', closesAt: '2026-12-14T16:30:00.500Z' }
const opening = Date.parse(schedule.opensAt)
const closing = Date.parse(schedule.closesAt)

test('Open now includes the opening instant and excludes the closing instant', () => {
  expect(isOpportunityOpen(schedule, opening - 1)).toBe(false)
  expect(isOpportunityOpen(schedule, opening)).toBe(true)
  expect(isOpportunityOpen(schedule, closing - 1)).toBe(true)
  expect(isOpportunityOpen(schedule, closing)).toBe(false)
  expect(isOpportunityOpen(schedule, closing + 1)).toBe(false)
})

test('an invalid or empty publication window cannot appear under Open now', () => {
  expect(isOpportunityOpen({}, opening)).toBe(false)
  expect(isOpportunityOpen({ ...schedule, opensAt: 'invalid' }, opening)).toBe(false)
  expect(isOpportunityOpen({ ...schedule, closesAt: 'invalid' }, opening)).toBe(false)
  expect(isOpportunityOpen({ ...schedule, closesAt: schedule.opensAt }, opening)).toBe(false)
})

test('paused publications leave Open now even inside the published window', () => {
  const paused = { ...schedule, intakePaused: true }
  expect(isOpportunityOpen(paused, opening)).toBe(false)
  expect(isOpportunityOpen({ ...paused, intakePaused: false }, opening)).toBe(true)
})

test('listings distinguish scheduling, pause and closure in both languages', () => {
  expect(opportunityStatus(opportunityState(schedule, opening - 1), 'en')).toBe('Scheduled')
  expect(opportunityStatus(opportunityState(schedule, opening), 'fr')).toBeUndefined()
  const paused = { ...schedule, intakePaused: true }
  expect(opportunityStatus(opportunityState(paused, opening), 'fr')).toBe('Réception des demandes suspendue')
  expect(opportunityStatus(opportunityState(paused, closing), 'en')).toBe('Closed')
})

test('localized schedules retain the UTC instant including fractional seconds', () => {
  expect(opportunityDate(schedule.opensAt, 'en')).toMatch(/December.*2:30:00\.500.*UTC/)
  expect(opportunityDate(schedule.opensAt, 'fr')).toMatch(/décembre.*14.*30.*500.*UTC/)
})

test('award amounts preserve zero, cents and missing values independently', () => {
  expect(listingAmounts({ minimumCents: 0, maximumCents: 12345 }, 'en')).toEqual({
    minimum: '$0.00', maximum: '$123.45', total: undefined,
  })
  expect(listingAmounts({ totalCents: 100001 }, 'fr').total).toMatch(/1\s000,01\s\$/)
})

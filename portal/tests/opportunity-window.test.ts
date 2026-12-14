import { expect, test } from 'bun:test'
import { isOpportunityOpen } from '../../shared/opportunityFilters'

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

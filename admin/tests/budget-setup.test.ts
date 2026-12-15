import { expect, test } from 'bun:test'
import { routeRecordId } from 'portal-portail-record-ids'
import { budgetReturnQuery, budgetSetupState, budgetYearOptions } from '../app/domain/budgetSetup'

const scope = { agencyId: '1301', agreementId: '1304' }
const query = { agency: routeRecordId('agency', scope.agencyId), record: routeRecordId('record', scope.agreementId), section: 'budget' }

test('only loaded years distinguish a first year from an exhausted agreement', () => {
  const first = { year: 2026, periodStart: '2026-04', label: '2026–27' }
  const second = { year: 2027, periodStart: '2027-04', label: '2027–28' }
  const budgets = [{ fiscalYear: first.year }, {}]
  expect(budgetYearOptions(undefined, budgets)).toBeUndefined()
  expect(budgetYearOptions([], [])).toEqual({ available: [], guidance: 'noAgencyYears' })
  expect(budgetYearOptions([first], budgets)).toEqual({ available: [], guidance: 'allYearsAssigned' })
  expect(budgetYearOptions([first, second], budgets)).toEqual({ available: [second] })
  expect(budgetYearOptions([first], [])).toEqual({ available: [first] })
})

test('setup returns only to the same agency and stream, preserving the selected budget', () => {
  const years = budgetSetupState(scope)
  expect(budgetReturnQuery(years, scope)).toEqual(query)
  expect(budgetReturnQuery(years, { agencyId: '2' })).toBeUndefined()
  const stream = { ...scope, streamId: '1303', budgetId: '1432' }
  const costs = budgetSetupState(stream)
  expect(budgetReturnQuery(costs, stream)).toEqual({ ...query, budget: routeRecordId('record', stream.budgetId) })
  expect(budgetReturnQuery(costs, { ...scope, streamId: '3' })).toBeUndefined()
  expect(budgetReturnQuery(costs, scope)).toBeUndefined()
  expect(budgetReturnQuery(years, stream)).toBeUndefined()
})

test('direct entry and malformed history cannot supply a return destination', () => {
  for (const state of [null, {}, { budgetOrigin: 'https://example.test' },
    { budgetOrigin: { ...query, record: scope.agreementId } },
    { budgetOrigin: { ...query, record: routeRecordId('agency', scope.agreementId) } },
    { budgetOrigin: { ...query, budget: '123' } },
  ]) expect(budgetReturnQuery(state, scope)).toBeUndefined()
})

test('budget setup retains catalogue navigation and drops unrelated destinations', () => {
  const filters = { catalogueSearch: 'Lake', cataloguePage: '2' }
  const state = budgetSetupState(scope, { ...filters, returnTo: 'https://example.test', record: '123' })
  expect(budgetReturnQuery(state, scope)).toEqual({ ...query, ...filters })
})

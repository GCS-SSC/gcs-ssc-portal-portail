import { readRouteId, routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import type { LocationQuery } from 'vue-router'
import type { AgencyFiscalYear } from './agencyFiscalYears'
import type { FundingRecord } from './agencyFunding'

export function isInvalidBudgetReference(value: unknown) {
  return value !== undefined && (typeof value !== 'string' || !readRouteId('record', value))
}

export function budgetYearOptions(years: readonly AgencyFiscalYear[] | undefined, budgets: readonly Pick<FundingRecord, 'fiscalYear'>[]) {
  if (!years) return
  const used = new Set(budgets.map(item => item.fiscalYear))
  const available = years.filter(year => !used.has(year.year))
  if (available.length) return { available }
  return { available, guidance: years.length ? 'allYearsAssigned' : 'noAgencyYears' } as const
}

type SetupScope = { agencyId: string; streamId?: string }

const catalogueFilters = z.object({
  catalogueSearch: z.string().optional().catch(undefined),
  cataloguePage: z.string().optional().catch(undefined),
})
const setupHistory = z.object({
  budgetOrigin: catalogueFilters.extend({
    agency: z.string(), stream: z.string().optional(), record: z.string(), budget: z.string().optional(),
  }),
})

export function budgetSetupState(input: SetupScope & { agreementId: string; budgetId?: string }, query: LocationQuery = {}) {
  return { budgetOrigin: {
    ...catalogueFilters.parse(query),
    agency: routeRecordId('agency', input.agencyId),
    record: routeRecordId('record', input.agreementId),
    ...(input.streamId && { stream: routeRecordId('stream', input.streamId) }),
    ...(input.budgetId && { budget: routeRecordId('record', input.budgetId) }),
  } }
}

export function budgetReturnQuery(state: unknown, scope: SetupScope) {
  const source = setupHistory.safeParse(state).data?.budgetOrigin
  if (!source || readRouteId('agency', source.agency) !== scope.agencyId
    || readRouteId('stream', source.stream) !== scope.streamId || !readRouteId('record', source.record)
    || isInvalidBudgetReference(source.budget)) return
  return { agency: source.agency, record: source.record, section: 'budget',
    ...(source.budget && { budget: source.budget }), ...catalogueFilters.parse(source) }
}

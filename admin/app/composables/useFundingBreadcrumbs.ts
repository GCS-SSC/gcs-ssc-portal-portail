import type { LocationQuery } from 'vue-router'
import { isInvalidBudgetReference } from '../domain/budgetSetup'

export function fundingPage(query: LocationQuery) {
  if (isInvalidBudgetReference(query.budget)) return 'invalid'
  if (query.record !== undefined) return 'detail'
  return query.view === 'catalogue' ? 'catalogue' : 'workspace'
}

export function useFundingBreadcrumbs() {
  return useState<{ path: string; workspace: boolean; items: { label: string; to: string }[] } | undefined>('admin-funding-breadcrumbs')
}

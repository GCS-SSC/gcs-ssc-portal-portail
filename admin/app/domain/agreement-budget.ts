import { centsText, moneyCents } from '@gcs-ssc-portal-portail/forms'
import type { ContextRevision } from './production'
import type { FundingRecord } from './agencyFunding'

type FiscalYear = Extract<ContextRevision['context'], { kind: 'agreement' }>['financial'][number]

export const manualBudgetCurrency = 'CAD'

const dollars = (cents: number) => centsText(BigInt(cents))

export function budgetInCents(year: FiscalYear) {
  const { balance } = year
  return {
    ...year,
    balance: {
      ...balance,
      agreementValue: moneyCents(balance.agreementValue),
      alreadyClaimed: moneyCents(balance.alreadyClaimed),
      categories: balance.categories.map(category => ({
        ...category,
        subsections: category.subsections.map(item => ({
          ...item, allocatedAmount: moneyCents(item.allocatedAmount), alreadyClaimed: moneyCents(item.alreadyClaimed),
        })),
      })),
    },
  }
}

export function agreementBudgetYear(input: {
  records: readonly FundingRecord[]
  budgetId: string
  periodStart: string
  balances?: FiscalYear['balance']
  asOf: string
}): FiscalYear {
  const { records, budgetId, periodStart, balances, asOf } = input
  const byParent = Map.groupBy(records, item => item.parentId)
  const children = (id: string) => byParent.get(id) ?? []
  const streamCategories = new Map(records.filter(item => item.kind === 'streamCategory').map(item => [item.id, item.title]))
  let totalCents = 0
  const lines: FiscalYear['lines'] = []
  const categories = children(budgetId).filter(item => item.kind === 'category').flatMap(category => {
    const label = streamCategories.get(category.streamCategoryId ?? '') ?? category.title
    const categoryId = 'category-' + category.id
    const priorCategory = balances?.categories.find(item => item.id === categoryId)
    const subsections = children(category.id).flatMap(section => {
      const items = section.kind === 'lineItem' ? [section] : children(section.id).filter(item => item.kind === 'lineItem')
      if (!items.length) return []
      const subsectionId = 'section-' + section.id
      const amount = items.reduce((sum, item) => sum + (item.amountCents ?? 0), 0)
      totalCents += amount
      const first = items[0]
      if (items.length === 1 && first) lines.push({ categoryId, subsectionId, budgetLineItemId: first.id })
      if (items.length > 1) {
        for (const item of items)
          lines.push({ categoryId, subsectionId, lineItemId: 'item-' + item.id, budgetLineItemId: item.id })
      }
      return [{
        id: subsectionId, label: section.title, allocatedAmount: dollars(amount),
        alreadyClaimed: priorCategory?.subsections.find(item => item.id === subsectionId)?.alreadyClaimed ?? '0.00',
        ...(items.length > 1 ? { lineItems: items.map(item => ({ id: 'item-' + item.id, label: item.title })) } : {}),
      }]
    })
    return subsections.length ? [{ id: categoryId, label, subsections }] : []
  })
  return {
    fiscalYearId: budgetId, lines,
    balance: {
      ...balances, currency: balances?.currency ?? manualBudgetCurrency, periodStart, asOf,
      agreementValue: dollars(totalCents),
      alreadyClaimed: balances?.alreadyClaimed ?? '0.00', categories,
    },
  }
}

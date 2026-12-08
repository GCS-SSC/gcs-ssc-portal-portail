import type { ContextRevision } from './production'
import type { FundingRecord } from './agencyFunding'

type FiscalYear = Extract<ContextRevision['context'], { kind: 'agreement' }>['financial'][number]

const dollars = (cents: number) => (cents / 100).toFixed(2)

export function agreementBudgetYear(input: {
  records: FundingRecord[]
  budgetId: string
  periodStart: string
  prior?: FiscalYear
  asOf: string
}): FiscalYear {
  const { records, budgetId, periodStart, prior, asOf } = input
  const children = (id: string) => records.filter(item => item.parentId === id)
  let totalCents = 0
  const lines: FiscalYear['lines'] = []
  const categories = children(budgetId).filter(item => item.kind === 'category').flatMap(category => {
    const categoryId = 'category-' + category.id
    const priorCategory = prior?.balance.categories.find(item => item.id === categoryId)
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
    return subsections.length ? [{ id: categoryId, label: category.title, subsections }] : []
  })
  return {
    fiscalYearId: budgetId, lines,
    balance: {
      ...prior?.balance, currency: prior?.balance.currency ?? 'CAD', periodStart, asOf,
      agreementValue: dollars(totalCents),
      alreadyClaimed: prior?.balance.alreadyClaimed ?? '0.00', categories,
    },
  }
}

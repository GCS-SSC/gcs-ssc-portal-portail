import { financialAdvisories, financialAnswerCents, financialIssues, readClaimAnswer, readForecastAnswer } from '@gcs-ssc-portal-portail/forms'
import type { FinancialConfig, SurveyQuestion } from '@gcs-ssc-portal-portail/forms'
import type { Publication } from './publication'

type FinancialQuestion = Extract<SurveyQuestion, { type: 'claim' | 'forecast' }>
type BudgetYear = Extract<Publication['context'], { kind: 'agreement' }>['financial'][number]

export function financialContext(publication: Publication, config: FinancialConfig) {
  return publication.context.kind === 'agreement' ? publication.context.financial.find(year =>
    year.balance.periodStart === config.periodStart && year.balance.currency === config.currency) : undefined
}

function lineBalance(config: FinancialConfig, categoryId: string, subsectionId: string) {
  return config.categories.find(category => category.id === categoryId)?.subsections.find(line => line.id === subsectionId)
}

function lineMapping(year: BudgetYear, categoryId: string, subsectionId: string, lineItemId?: string) {
  return year.lines.find(line =>
    line.categoryId === categoryId && line.subsectionId === subsectionId && line.lineItemId === lineItemId)?.budgetLineItemId
}

export function assessFinancial(question: FinancialQuestion, raw: string, year: BudgetYear) {
  const answer = question.type === 'claim' ? readClaimAnswer(raw) : readForecastAnswer(raw)
  const applicable: FinancialQuestion = {
    ...question,
    config: {
      ...question.config,
      agreementValue: year.balance.agreementValue,
      alreadyClaimed: year.balance.alreadyClaimed,
      asOf: year.balance.asOf,
      categories: question.config.categories.map(category => ({
        ...category,
        subsections: category.subsections.map(line => {
          const current = lineBalance(year.balance, category.id, line.id)
          return current ? { ...line, allocatedAmount: current.allocatedAmount, alreadyClaimed: current.alreadyClaimed } : line
        }),
      })),
    },
  }
  const relevant = (answer?.rows ?? []).filter(row => 'amount' in row ? row.amount !== '' : row.amounts.some(Boolean))
  const remaining = (allocated: string, claimed: string) =>
    (financialAnswerCents(allocated) - financialAnswerCents(claimed)).toString()
  const signature = relevant.length ? [
    year.fiscalYearId,
    remaining(year.balance.agreementValue, year.balance.alreadyClaimed),
    relevant.map(row => {
      const line = lineBalance(year.balance, row.categoryId, row.subsectionId)
      return [row.categoryId, row.subsectionId,
        line ? remaining(line.allocatedAmount, line.alreadyClaimed) : null,
        lineMapping(year, row.categoryId, row.subsectionId, 'amount' in row ? row.lineItemId : undefined) ?? null]
    }),
  ] : []
  const issues = financialIssues(applicable, raw)
  if (relevant.some(row => !lineBalance(year.balance, row.categoryId, row.subsectionId)))
    issues.push({ path: '', code: 'choice' })
  return { signature, issues, advisories: financialAdvisories(applicable, raw) }
}

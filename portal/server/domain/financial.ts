import { z } from 'zod'
import { financialAdvisories, financialAnswerCents, financialIssues, readClaimAnswer, readForecastAnswer } from '@gcs-ssc-portal-portail/forms'
import type { FinancialConfig, SurveyQuestion } from '@gcs-ssc-portal-portail/forms'
import type { Publication } from './publication'

type FinancialQuestion = Extract<SurveyQuestion, { type: 'claim' | 'forecast' }>
type BudgetYear = Extract<Publication['context'], { kind: 'agreement' }>['financial'][number]
const positiveId = z.string().regex(/^[1-9][0-9]{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n)
const maxAmount = 9223372036854775807n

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

const blocked = (reason: string) => ({ kind: 'blocked', reason } as const)

export function nativeDelivery(question: FinancialQuestion, raw: string, snapshot: Publication, year: BudgetYear, submittedAt: string) {
  const identity = {
    agreementId: snapshot.link.contextId,
    streamId: snapshot.context.streamId,
    applicantRecipientId: snapshot.link.proponentId,
    fiscalYearId: year.fiscalYearId,
  }
  if (!snapshot.link.connectionId || !Object.values(identity).every(value => positiveId.safeParse(value).success)
    || !question.config.periodStart.endsWith('-04')) return blocked('native-scope-unmapped')

  const currency = question.config.currency
  function money(rawAmount: string) {
    const cents = financialAnswerCents(rawAmount)
    if (cents < 0n || cents > maxAmount || (currency === 'JPY' && cents % 100n !== 0n)) return undefined
    return { amount: (currency === 'JPY' ? cents / 100n : cents).toString(), currency }
  }

  if (question.type === 'claim') {
    const answer = readClaimAnswer(raw)
    if (!answer?.rows.length) return blocked('claim-empty')
    const lineItems = []
    for (const row of answer.rows) {
      const amount = money(row.amount)
      const budgetLineItemId = lineMapping(year, row.categoryId, row.subsectionId, row.lineItemId)
      if (!amount || !budgetLineItemId) return blocked('claim-line-unmapped')
      const category = question.config.categories.find(item => item.id === row.categoryId)
      const subsection = category?.subsections.find(item => item.id === row.subsectionId)
      lineItems.push({ sourceLineId: row.id, budgetLineItemId, description: row.description,
        submittedCostCategory: category?.label.en ?? null, submittedCostSubsection: subsection?.label.en ?? null,
        submittedLineItem: subsection?.lineItems?.find(item => item.id === row.lineItemId)?.label.en ?? null,
        amount })
    }
    return {
      kind: question.type,
      payload: { ...identity, periodStart: answer.periodStart, periodEnd: answer.periodEnd,
        isFinalForYear: answer.isFinal, receivedDate: submittedAt.slice(0, 10), lineItems },
    }
  }

  const answer = readForecastAnswer(raw)
  if (!answer?.rows.length) return blocked('forecast-empty')
  const lineItems = []
  const seen = new Set<string>()
  for (const row of answer.rows) {
    const budgetLineItemId = lineMapping(year, row.categoryId, row.subsectionId)
    if (!budgetLineItemId || seen.has(budgetLineItemId)) return blocked('forecast-line-unmapped')
    seen.add(budgetLineItemId)
    for (let month = 0; month < 12; month += 1) {
      const value = question.config.cadence === 'quarterly'
        ? month % 3 === 2 ? row.amounts[Math.floor(month / 3)] : '0'
        : row.amounts[month]
      const amount = value ? money(value) : undefined
      if (!amount) return blocked('forecast-amount-invalid')
      lineItems.push({ budgetLineItemId, month, amount })
    }
  }
  return { kind: question.type, payload: { ...identity, lineItems } }
}

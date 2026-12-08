import { financialAnswerCents, parseChoices, parseList, parseTable } from '@gcs-ssc-portal-portail/forms'
import type { AdvancedQuestion, SurveyAnswers, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { z } from 'zod'
import type { FinancialField } from './publication'

const memberIds = z.object({ fields: z.array(z.object({ id: z.string() })) })

function scalarAnswer(question: AdvancedQuestion, raw: string) {
  switch (question.type) {
    case 'number': return Number(raw)
    case 'currency': return { amount: financialAnswerCents(raw).toString(), currency: question.currency }
    case 'select': return [raw.slice('option-'.length)]
    case 'checkboxes': case 'multiselect': return parseChoices(raw).map(value => value.slice('option-'.length))
    default: return raw
  }
}

export function streamFinancialAnswers(fields: readonly FinancialField[], definition: SurveyDefinition, answers: SurveyAnswers) {
  const values: Record<string, z.infer<ReturnType<typeof z.json>>> = {}
  const questions = new Map(definition.questions.map(question => [question.id, question]))
  for (const field of fields) {
    const { fieldId, structure } = field.definition
    const key = `gcs-field-${fieldId}`
    const question = questions.get(key)
    const raw = answers[key]
    if (!question || !raw?.trim()) continue
    if (question.type === 'table') {
      const rows = parseTable(raw, question.maxRows).map(row => ({
        id: row.id, cells: Object.fromEntries(Object.entries(row.cells)
          .filter(([, value]) => value.trim()).map(([id, value]) => [id.slice('cell-'.length), value])),
      }))
      if (rows.length) values[fieldId] = { rows }
    } else if (question.type === 'repeat') {
      const members = memberIds.parse(structure).fields
      const rows = parseList(raw, question.maxItems).map(row => {
        const cells = Object.fromEntries(members.flatMap(({ id }, index) => {
          const childKey = `${key}-child-${index}`
          const child = questions.get(childKey)
          const value = answers[`${childKey}@${row.id}`]
          return child && value?.trim() ? [[id, scalarAnswer(child, value)] as const] : []
        }))
        return { id: row.id, cells }
      })
      if (rows.length) values[fieldId] = { rows }
    } else {
      const value = scalarAnswer(question, raw)
      if (!Array.isArray(value) || value.length) values[fieldId] = value
    }
  }
  return values
}

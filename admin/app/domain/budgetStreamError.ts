import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { readApiError } from 'gcs-common-api-errors'

export function staleBudgetLabel(error: unknown, definition: SurveyDefinition) {
  const { status, data } = readApiError(error)
  if (status !== 422 || data?.code !== 'VALIDATION_FAILED') return
  const detail = data.details?.find(item => item.code === 'BUDGET_STREAMS_CHANGED')
  const match = detail?.path.match(/^questions\.(0|[1-9]\d*)\.config\.sourceStreamIds$/)
  if (!match) return
  const question = definition.questions[Number(match[1])]
  if (question?.type === 'budget' && question.config.sourceStreamIds) return question.label
}

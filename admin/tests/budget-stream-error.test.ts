import { expect, test } from 'bun:test'
import { applicationQuestionSchema, createFormDefinition, defaultGrantConfig } from '@gcs-ssc-portal-portail/forms'
import { staleBudgetLabel } from '../app/domain/budgetStreamError'

test('only resolve a stale stream field against the submitted Budget question', () => {
  const label = { en: 'Event costs', fr: 'Frais de l’activité' }
  const config = defaultGrantConfig('budget')
  const manual = applicationQuestionSchema.parse({ id: 'manual', type: 'budget', config, label, required: true })
  const linked = applicationQuestionSchema.parse({ ...manual, id: 'linked', config: { ...config, sourceStreamIds: ['1'] } })
  const definition = { ...createFormDefinition(), questions: [manual, linked] }
  function rejection(status = 422, index = '1', code = 'BUDGET_STREAMS_CHANGED') {
    const details = [{ code, path: `questions.${index}.config.sourceStreamIds`, message: 'untrusted' }]
    return { response: { status }, data: { data: { code: 'VALIDATION_FAILED', message: 'untrusted', details } } }
  }
  expect(staleBudgetLabel(rejection(), definition)).toEqual(label)
  for (const error of [rejection(403), rejection(422, '0'), rejection(422, '2'), rejection(422, '1.more'),
    rejection(422, '1', 'other'), { status: 422 }])
    expect(staleBudgetLabel(error, definition)).toBeUndefined()
})

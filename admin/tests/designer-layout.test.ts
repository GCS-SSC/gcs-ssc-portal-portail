import { expect, test } from 'bun:test'
import { designerContainers, designerLayout } from '@gcs-ssc-portal-portail/forms/designer-layout'
import { resolveSurvey, surveySchema, validateSurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'

const title = { en: 'Demo', fr: 'Démo' }
const ending = { en: 'You cannot continue.', fr: 'Vous ne pouvez pas continuer.' }
const definition: SurveyDefinition = {
  schemaVersion: 6, title,
  questions: [
    { id: 'eligible', label: title, required: true, type: 'select', options: [{ value: 'yes', label: title }, { value: 'no', label: title }] },
    { id: 'amount', label: title, required: true, type: 'number' },
    { id: 'documents', label: title, required: false, type: 'repeat', maxItems: 5 },
    { id: 'name', label: title, required: false, type: 'text', maxLength: 50 },
    { id: 'proof', label: title, required: false, type: 'upload' },
    {
      id: 'reason', label: title, required: false, type: 'text', maxLength: 80,
      rules: [{ kind: 'length', min: 8 }],
    },
  ],
  pages: [
    {
      id: 'intake', title, questionIds: ['eligible'], groups: [
        {
          id: 'section', title, questionIds: ['amount'], groups: [
            { id: 'subsection', title, questionIds: ['documents'], groups: [] },
          ],
        },
        { id: 'repeat_set', title, repeatFor: 'documents', questionIds: ['name', 'proof'], groups: [] },
      ],
      branches: [{
        when: { match: 'all', conditions: [
          { questionId: 'eligible', operator: 'equals', value: 'no' },
          { questionId: 'amount', operator: 'greaterThan', value: '100' },
        ] },
        destination: { kind: 'end', message: ending },
      }],
    },
    { id: 'details', title, questionIds: ['reason'], groups: [], branches: [] },
  ],
}

test('authoring sources follow nested placement and isolate repeat answers from later pages', () => {
  const valid = surveySchema.parse(definition)
  const layout = designerLayout(valid)
  const ids = (target: string, afterPage = false) => layout.sources(target, afterPage).map(question => question.id)
  expect(ids('proof')).toEqual(['eligible', 'amount', 'documents', 'name'])
  expect(ids('intake', true)).toEqual(['eligible', 'amount', 'documents'])
  expect(ids('reason')).toEqual(['eligible', 'amount', 'documents'])
  expect(designerContainers(valid).filter(item => item.repeating).map(item => item.questionIds)).toEqual([['name', 'proof']])
})

test('compound exit and validation follow the authored route', () => {
  const valid = surveySchema.parse(definition)
  const ended = resolveSurvey(valid, { eligible: 'no', amount: '101', reason: 'Prior draft' })
  expect(ended.ending).toEqual(ending)
  expect(ended.pages.map(page => page.id)).toEqual(['intake'])
  expect(ended.answers.reason).toBeUndefined()
  const answers = { eligible: 'yes', amount: '101', reason: 'short' }
  expect(resolveSurvey(valid, answers).pages.map(page => page.id)).toEqual(['intake', 'details'])
  expect(validateSurveyAnswers(valid, answers).errors.reason).toBe('rule')
})

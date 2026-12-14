import { expect, test } from 'bun:test'
import { createFormDefinition } from '@gcs-ssc-portal-portail/forms'
import { dependency, moveQuestion, moveSection, ordered } from '../app/domain/applicationSections'
import { builderIssues } from '../app/domain/builderValidation'

function conditionalForm() {
  const definition = createFormDefinition()
  definition.title.en = ''
  const source = definition.questions[0]!
  if (source.type !== 'text') throw new Error()
  definition.questions.push({
    ...source, id: 'dependent', required: false,
    rules: [{ kind: 'required', when: { match: 'all', conditions: [{ questionId: source.id, operator: 'answered' }] } }],
  })
  definition.pages[0]!.questionIds.push('dependent')
  return definition
}

test('a missing English form title cannot allow a move ahead of a required-rule source', () => {
  const definition = conditionalForm()
  expect(builderIssues(definition, 'section')).toEqual([])
  const moved = moveQuestion(definition, 'dependent', -1)
  expect(builderIssues(moved, 'section')).toHaveLength(1)
  expect(dependency(moved)).toBe('dependent → q_1')
})

test('an unfinished form blocks moving or deleting the source section until the rule is removed', () => {
  const definition = conditionalForm()
  definition.designer = { intro: { en: 'Start', fr: '' } }
  const first = definition.pages[0]!
  first.questionIds = ['q_1']
  const second = { ...first, id: 'second', questionIds: ['dependent'] }
  definition.pages.push(second)
  expect(dependency(definition)).toBeUndefined()
  expect(dependency(moveSection(definition, 0, 1))).toBe('dependent → q_1')
  expect(dependency(ordered(definition, [second]))).toBe('dependent → q_1')
  const dependent = definition.questions[1]!
  if (dependent.type !== 'text') throw new Error()
  delete dependent.rules
  expect(dependency(moveSection(definition, 0, 1))).toBeUndefined()
  expect(dependency(ordered(definition, [second]))).toBeUndefined()
  expect(dependency(ordered(definition, []))).toBeUndefined()
})

test('schema conflicts identify the affected question even when both form titles are empty', () => {
  const definition = conditionalForm()
  definition.title.fr = ''
  const question = definition.questions[0]!
  if (question.type !== 'text') throw new Error()
  question.rules = [{ kind: 'length', min: 201 }]
  expect(dependency(definition)).toBe(question.id)
})

test('a conflict without a schema path falls back to a section ID when titles are blank', () => {
  const definition = conditionalForm()
  definition.title.fr = ''
  const page = definition.pages[0]!
  definition.pages.push({ ...page, questionIds: [] })
  expect(builderIssues(definition, 'section')[0]?.path).toEqual([])
  expect(dependency(definition)).toBe(page.id)
})

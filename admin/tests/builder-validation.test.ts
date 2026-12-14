import { expect, test } from 'bun:test'
import { createFormDefinition } from '@gcs-ssc-portal-portail/forms'
import { builderIssues } from '../app/domain/builderValidation'

test('an unfinished application can be saved without questions, but partial bilingual settings remain editable', () => {
  const definition = createFormDefinition()
  definition.questions = []
  definition.pages[0]!.questionIds = []
  expect(builderIssues(definition)).toEqual([])
  definition.designer = { intro: { en: 'Start', fr: '' } }
  expect(builderIssues(definition)[0]?.path).toEqual(['designer', 'intro', 'fr'])
  expect(builderIssues(definition, 'section')).toEqual([])
  definition.designer.intro!.fr = 'Début'
  expect(builderIssues(definition)).toEqual([])
})

test('unfinished translations do not mask a broken rule or prevent repairing it', () => {
  const definition = createFormDefinition()
  definition.title.fr = ''
  const question = definition.questions[0]!
  if (question.type !== 'text') throw new Error()
  question.rules = [{ kind: 'length', min: 201 }]
  expect(builderIssues(definition, 'section')[0]?.path).toEqual(['questions', 0, 'rules', 0])
  question.rules[0] = { kind: 'length', min: 1, message: { en: 'Enter text', fr: '' } }
  expect(builderIssues(definition, 'section')[0]?.path).toContain('questions')
  question.rules[0].message!.fr = 'Entrez du texte'
  expect(builderIssues(definition, 'section')).toEqual([])
  expect(builderIssues(definition)[0]?.path).toEqual(['title', 'fr'])
})

test('an empty section still requires a bilingual exit message and nested group titles', () => {
  const definition = createFormDefinition()
  const page = definition.pages[0]!
  definition.questions = []
  page.questionIds = []
  page.next = { kind: 'end', message: { en: 'Stop', fr: '' } }
  page.groups = [{ id: 'g', title: { en: '', fr: 'Groupe' }, questionIds: [], groups: [] }]
  expect(builderIssues(definition, 'section').map(issue => issue.path)).toEqual([
    ['pages', 0, 'groups', 0, 'title', 'en'], ['pages', 0, 'next', 'message', 'fr'],
  ])
  page.groups[0]!.title.en = 'Group'
  page.next.message!.fr = 'Fin'
  expect(builderIssues(definition, 'section')).toEqual([])
})

import { reactive } from 'vue'
import { expect, test } from 'bun:test'
import { createFormDefinition, validateSurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import { addToSection, answerKind, buildQuestion, dependency, kinds, moveQuestion, moveSection, ordered, questionDraft, saveQuestion, validPrompt } from '../app/domain/applicationSections'
import type { Kind, Question } from '../app/domain/applicationSections'

const label = { en: 'Project', fr: 'Projet' }
const second = { en: 'Budget', fr: 'Budget' }
function draft(kind: Kind) {
  return { ...questionDraft(), label, optional: 'yes', kind, options: [{ label, value: 'a' }, { label: second, value: 'b' }] }
}
function field(kind: Kind, id: string): Question {
  const question = buildQuestion(draft(kind), id)
  if (!question) throw new Error(kind)
  return question
}

test('requires explicit optionality and accepts bilingual descriptions through 1,000 characters', () => {
  const value = draft('text')
  expect(validPrompt({ ...value, optional: '' })).toBe(false)
  expect(validPrompt({ ...value, label: { en: 'Title', fr: ' ' } })).toBe(false)
  value.hint.en = 'a'.repeat(1000)
  expect(validPrompt(value)).toBe(false)
  value.hint.fr = value.hint.en
  expect(buildQuestion(value, 'prompt')?.hint).toEqual(value.hint)
  value.hint.fr += 'a'
  expect(buildQuestion(value, 'prompt')).toBeUndefined()
})

test('seven answer types round-trip and preserve choice IDs when renamed', () => {
  for (const kind of kinds) {
    const original = field(kind, 'original')
    expect(answerKind(original)).toBe(kind)
    const edit = questionDraft(original)
    edit.label = second
    expect(buildQuestion(edit, original.id, original)).toEqual({ ...original, label: second })
  }
  const multiple = draft('select')
  multiple.options[1] = { value: 'b', label: { en: ' project ', fr: 'Autre' } }
  expect(buildQuestion(multiple, 'duplicate')).toBeUndefined()
  expect(buildQuestion({ ...multiple, options: [] }, 'none')).toBeUndefined()
})

test('word limits reject fractions and out-of-range values and retain edited limits', () => {
  expect(field('text', 'short')).toMatchObject({ wordLimit: 300 })
  const long = field('textarea', 'long')
  expect(long).toMatchObject({ wordLimit: 5000 })
  for (const words of ['0', '5001', '-2', '1.2', '3e2', '']) {
    expect(buildQuestion({ ...draft('textarea'), words }, long.id, long)).toBeUndefined()
  }
  expect(buildQuestion({ ...draft('textarea'), words: '20' }, long.id, long)).toMatchObject({ wordLimit: 20 })
})

test('append to a second section once, edit in place and isolate working changes', () => {
  const original = createFormDefinition()
  original.pages.push({ id: 'money', title: second, questionIds: [], branches: [], groups: [] })
  const upload = field('upload', 'proof')
  const added = saveQuestion(original, 'money', upload)
  expect(added.pages.map(page => page.questionIds)).toEqual([['q_1'], ['proof']])
  expect(validateSurveyAnswers(added, {}).errors.proof).toBeUndefined()
  const edited = saveQuestion(added, 'money', { ...upload, required: true })
  expect(edited.questions.map(item => item.id)).toEqual(['q_1', 'proof'])
  expect(validateSurveyAnswers(edited, {}).errors.proof).toBe('required')
  expect(original.pages[1]?.questionIds).toEqual([])
  expect(ordered(edited, edited.pages.slice(0, 1)).questions).toEqual(original.questions)
  expect(ordered(edited, []).questions).toEqual([])
})

test('prevent broken forward destinations and visibility references on page and question moves or deletion', () => {
  const initial = createFormDefinition()
  const first = initial.pages[0]
  if (!first) throw new Error('Missing page')
  const dependent: Question = { ...field('date', 'end'), visibleWhen: { match: 'all', conditions: [{ questionId: 'q_1', operator: 'answered' }] } }
  const samePage = saveQuestion(initial, first.id, dependent)
  expect(dependency(samePage)).toBeUndefined()
  expect(dependency(moveQuestion(samePage, 'end', -1))).toContain('q_1')
  initial.pages.push({ ...first, id: 'other', questionIds: [] })
  const different = saveQuestion(initial, 'other', dependent)
  expect(dependency(moveSection(different, 0, 1))).toContain('q_1')
  expect(dependency(ordered(different, different.pages.slice(1)))).toContain('q_1')
  expect(moveSection(different, 0, -1)).toBe(different)
  expect(moveSection(different, 1, 1)).toBe(different)
  first.next = { kind: 'page', pageId: 'other' }
  expect(dependency(moveSection(initial, 0, 1))).toContain('other')
  expect(dependency(ordered(initial, [first]))).toContain('other')
})

test('reordering and changing type keep stable IDs and visibility without stale choice settings', () => {
  const initial = createFormDefinition()
  const first = initial.pages[0]
  if (!first) throw new Error('Missing page')
  const source = field('select', 'choice')
  const original = { ...source, visibleWhen: { match: 'all' as const, conditions: [{ questionId: 'q_1', operator: 'answered' as const }] } }
  const changed = buildQuestion(draft('date'), source.id, original)
  expect(changed).toMatchObject({ id: 'choice', type: 'date', visibleWhen: original.visibleWhen })
  expect(changed).not.toHaveProperty('options')
  const added = saveQuestion(initial, first.id, source)
  const moved = moveQuestion(added, source.id, -1)
  expect(moved.questions.map(item => item.id)).toEqual(['choice', 'q_1'])
  expect(moved.pages[0]?.questionIds).toEqual(['choice', 'q_1'])
  moved.pages.push({ ...first, id: 'empty', questionIds: [] })
  const reordered = moveSection(moved, 1, -1)
  expect(reordered.pages.map(item => item.id)).toEqual(['empty', first.id])
  expect(dependency(reordered)).toBeUndefined()
})

test('library fields and repeating children stay in the chosen section, with agreement-only types gated', () => {
  const definition = createFormDefinition()
  definition.pages.push({ id: 'budget', title: second, questionIds: [], groups: [], branches: [] })
  expect(addToSection(definition, 'budget', 'claim')).toBeUndefined()
  expect(addToSection(definition, 'budget', 'forecast')).toBeUndefined()
  expect(addToSection(definition, 'absent', 'currency')).toBeUndefined()
  const result = addToSection(definition, 'budget', 'repeat')
  expect(result?.definition.pages[0]).toEqual(definition.pages[0])
  expect(result?.definition.pages[1]?.questionIds).toEqual([result?.id])
  expect(result?.definition.pages[1]?.groups[0]?.repeatFor).toBe(result?.id)
  expect(result?.definition.questions.map(item => item.type)).toEqual(['text', 'repeat', 'text'])
  expect(definition.questions).toHaveLength(1)
})

test('changing a library prompt keeps its original character limit and upload policy', () => {
  const oldText = { id: 'short', type: 'text', maxLength: 120, label, required: true } as const
  const oldUpload = { id: 'files', type: 'upload', maxFiles: 2, label, required: true } as const
  for (const previous of [oldText, oldUpload]) {
    const updated = buildQuestion({ ...questionDraft(previous), label: second }, previous.id, previous)
    expect(updated).toEqual({ ...previous, label: second })
  }
})

test('edited reactive prompts can be cloned when the next question is added or moved', () => {
  for (const kind of ['text', 'yesNo', 'upload'] as const) {
    const original = field(kind, 'q_1')
    const edit = reactive(questionDraft(original))
    edit.label.en = 'Changed'
    edit.hint = { en: 'Explain', fr: 'Expliquez' }
    const modified = buildQuestion(edit, original.id, original)
    if (!modified) throw new Error(kind)
    const first = saveQuestion(createFormDefinition(), 'details', modified)
    const secondQuestion = saveQuestion(first, 'details', field('date', 'when'))
    expect(moveQuestion(secondQuestion, 'when', -1).questions.map(item => item.label.en)).toEqual(['Project', 'Changed'])
  }
})

test('unfinished form messages do not block section work before final validation', () => {
  const definition = createFormDefinition()
  definition.designer = { intro: { en: 'Start here', fr: '' } }
  expect(dependency(definition)).toBeUndefined()
})

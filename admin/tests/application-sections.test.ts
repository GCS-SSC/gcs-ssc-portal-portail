import { reactive } from 'vue'
import { expect, test } from 'bun:test'
import { createFormDefinition, fieldKinds, validateSurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import { addToSection, answerKind, answerPart, buildQuestion, dependency, earlierAnswers, kinds, moveQuestion, moveSection, newColumn, ordered, questionDraft, saveQuestion, validPrompt } from '../app/domain/applicationSections'
import { createGrantSettings, switchBudgetSource } from '../app/domain/grantSettings'
import { applicationSections } from '../app/locales/applicationSections'
import type { Kind, Question } from '../app/domain/applicationSections'

const label = { en: 'Project', fr: 'Projet' }
const second = { en: 'Budget', fr: 'Budget' }
function draft(kind: Kind) {
  const config = questionDraft()
  if (kind === 'table') config.columns = [{ ...newColumn(), label: { ...label } }]
  if (kind === 'activities' || kind === 'budget') config.grant = createGrantSettings(kind)
  if (config.grant?.type === 'budget') switchBudgetSource(config.grant, 'manual')
  if (kind === 'computed') config.calculation.parts = [answerPart({ en: 'Project — ', fr: 'Projet — ' }, 'q_1')]
  return { ...config, label, optional: 'yes', kind, options: [{ label, value: 'a' }, { label: second, value: 'b' }] }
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

test('all answer types round-trip and preserve choice IDs when renamed', () => {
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
  expect(addToSection(definition, 'absent', 'claim')).toBeUndefined()
  const repeat = field('repeat', 'entries')
  const result = saveQuestion(definition, 'budget', repeat)
  expect(saveQuestion(result, 'budget', { ...repeat, label: second }).pages).toEqual(result.pages)
  expect(dependency(result)).toBeUndefined()
  expect(result.pages[0]).toEqual(definition.pages[0])
  expect(result.pages[1]?.questionIds).toEqual([repeat.id])
  expect(result.pages[1]?.groups[0]?.repeatFor).toBe(repeat.id)
  expect(result.questions.map(item => item.type)).toEqual(['text', 'repeat', 'text'])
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

test('both languages offer every nonfinancial picker option with examples', () => {
  expect(kinds).toHaveLength(21)
  expect(kinds).toEqual(expect.arrayContaining(['email', 'number', 'table', 'activities', 'budget', 'computed']))
  const nonFinancial = fieldKinds.filter(kind => kind !== 'claim' && kind !== 'forecast')
  expect([...kinds].sort()).toEqual([...nonFinancial, 'yesNo', 'radio', 'dropdown'].sort())
  for (const copy of Object.values(applicationSections)) {
    expect(Object.keys(copy.types).sort()).toEqual([...kinds].sort())
    for (const kind of kinds) expect(copy.types[kind].every(value => value.trim())).toBe(true)
  }
})

test('explicit choice presentation survives prompt edits, including dropdowns with yes/no values', () => {
  const original = { ...field('yesNo', 'accept'), presentation: 'dropdown' as const }
  expect(answerKind(original)).toBe('dropdown')
  const edit = questionDraft(original)
  expect(buildQuestion(edit, original.id, original)).toEqual(original)
  edit.kind = 'radio'
  expect(buildQuestion(edit, original.id, original)).toEqual({ ...original, presentation: 'radio' })
  expect(answerKind(field('multiselect', 'many'))).toBe('multiselect')
  for (const kind of ['radio', 'dropdown', 'select'] as const) {
    const question = buildQuestion(draft(kind), 'location')
    if (question?.type !== 'select') throw new Error('Missing single choice')
    expect(question.presentation).toBe(kind === 'select' ? undefined : kind)
    expect(questionDraft(question).kind).toBe(kind)
  }
})

test('specialized settings respect currency, repeat and upload boundaries', () => {
  expect(buildQuestion({ ...draft('currency'), currency: 'EUR' }, 'money')).toMatchObject({ currency: 'EUR' })
  expect(buildQuestion({ ...draft('currency'), currency: 'ABC' }, 'money')).toBeUndefined()
  expect(buildQuestion({ ...draft('repeat'), maxItems: '50' }, 'rows')).toMatchObject({ maxItems: 50 })
  for (const maxItems of ['51', '0', '1.1', '1e1']) expect(buildQuestion({ ...draft('repeat'), maxItems }, 'rows')).toBeUndefined()
  const files = { ...draft('upload'), maxFiles: '2', maxBytes: '1024', accept: '.pdf, image/*' }
  expect(buildQuestion(files, 'proof')).toMatchObject({ maxFiles: 2, maxBytes: 1024, accept: ['.pdf', 'image/*'] })
  for (const invalid of [{ maxFiles: '11' }, { maxBytes: '0' }, { accept: 'pdf' }, { accept: '' }])
    expect(buildQuestion({ ...files, ...invalid }, 'proof')).toBeUndefined()
})

test('editing bilingual labels retains custom limits, currency rules and unrestricted file policies', () => {
  const originals: Question[] = [
    { id: 'money', type: 'currency', currency: 'GBP', required: true, label, rules: [{ kind: 'precision', decimalPlaces: 2, message: second }] },
    { id: 'items', type: 'repeat', maxItems: 17, required: true, label },
    { id: 'notes', type: 'textarea', wordLimit: 202, maxLength: 999, required: false, label },
    { id: 'any', type: 'upload', maxFiles: 4, maxBytes: 1024, accept: [], required: false, label },
    { id: 'photos', type: 'upload', maxFiles: 2, maxBytes: 2048, accept: ['image/*'], required: true, label },
  ]
  for (const original of originals) {
    const edit = reactive(questionDraft(original))
    edit.label = second
    expect(buildQuestion(edit, original.id, original)).toEqual({ ...original, label: second })
  }
})

test('table drafts retain column identity, required flags and totals without mutating the saved columns', () => {
  const table = draft('table')
  table.columns.push({ ...newColumn(), type: 'number', required: true, label: second })
  table.totals = 'both'
  table.maxRows = '100'
  const question = buildQuestion(table, 'costs')
  if (question?.type !== 'table') throw new Error('Missing table')
  expect(question).toMatchObject({ columns: table.columns, totals: 'both', maxRows: 100 })
  const edit = reactive(questionDraft(question))
  const first = edit.columns[0]!
  first.label.en = 'Renamed'
  expect(question.columns[0]?.label.en).toBe('Project')
  expect(buildQuestion(edit, question.id, question)).toMatchObject({ columns: [{ ...table.columns[0], label: { en: 'Renamed', fr: 'Projet' } }, table.columns[1]] })
  for (const maxRows of ['', '0', '101', '1e1', '0.5'])
    expect(buildQuestion({ ...edit, maxRows }, question.id)).toBeUndefined()
  first.label.fr = ' '
  expect(buildQuestion(edit, question.id)).toBeUndefined()
  expect(buildQuestion({ ...edit, columns: [] }, question.id)).toBeUndefined()
})

test('calculated text preserves ordered references across edits and never requires a response', () => {
  const calculation = draft('computed')
  calculation.optional = 'no'
  calculation.calculation.parts.push(answerPart({ en: ' / ', fr: ' et ' }, 'amount'), answerPart({ en: ' — ', fr: ' : ' }, 'q_1'))
  calculation.calculation.suffix = { en: '.', fr: ' !' }
  const question = buildQuestion(calculation, 'summary')
  if (question?.type !== 'computed') throw new Error('Missing calculated text')
  expect(question).toMatchObject({ required: false, sourceIds: ['q_1', 'amount'],
    template: { en: 'Project — {{q_1}} / {{amount}} — {{q_1}}.', fr: 'Projet — {{q_1}} et {{amount}} : {{q_1}} !' } })
  expect(buildQuestion(questionDraft(question), question.id, question)).toEqual(question)
  const edited = questionDraft(question)
  edited.calculation.parts[0]!.before.fr = 'Dossier — '
  edited.calculation.suffix.fr = '.'
  expect(buildQuestion(edited, question.id, question)).toEqual({
    ...question, template: { en: question.template.en, fr: 'Dossier — {{q_1}} et {{amount}} : {{q_1}}.' },
  })
  expect(question.template.fr).toBe('Projet — {{q_1}} et {{amount}} : {{q_1}} !')
  const initial = saveQuestion(createFormDefinition(), 'details', field('number', 'amount'))
  const saved = saveQuestion(initial, 'details', question)
  expect(dependency(saved)).toBeUndefined()
  expect(dependency(moveQuestion(saved, 'summary', -1))).toContain('amount')
  expect(earlierAnswers(saved, 'details', 'summary').map(item => item.id)).toEqual(['q_1', 'amount'])
  calculation.calculation.parts = [answerPart()]
  expect(buildQuestion(calculation, 'summary')).toBeUndefined()
  calculation.calculation.parts = [answerPart({ en: '', fr: 'x'.repeat(500) }, 'amount')]
  expect(buildQuestion(calculation, 'summary')).toBeUndefined()
})

test('calculated sources respect page placement, structure and repeat boundaries', () => {
  const definition = saveQuestion(createFormDefinition(), 'details', field('repeat', 'partners'))
  definition.pages.push({ id: 'next', title: second, questionIds: [], groups: [], branches: [] })
  const table = saveQuestion(definition, 'details', field('table', 'rows'))
  const later = saveQuestion(table, 'next', field('email', 'contactEmail'))
  expect(earlierAnswers(later, 'details').map(item => item.id)).toEqual(['q_1', 'partners'])
  expect(earlierAnswers(later, 'next').map(item => item.id)).toEqual(['q_1', 'partners', 'contactEmail'])
  expect(earlierAnswers(later, 'details', 'q_1')).toEqual([])
})

test('grant edits isolate settings and reject missing or mismatched configuration', () => {
  for (const kind of ['activities', 'budget'] as const) {
    const original = field(kind, 'grant')
    if (original.type !== kind) throw new Error('Missing grant')
    const edit = reactive(questionDraft(original))
    if (!edit.grant) throw new Error('Missing settings')
    edit.grant.config.maxRows = 7
    expect(original.config.maxRows).toBe(50)
    expect(buildQuestion(edit, original.id, original)).toMatchObject({ config: { maxRows: 7 } })
    expect(buildQuestion({ ...edit, grant: undefined }, original.id)).toBeUndefined()
    edit.kind = kind === 'activities' ? 'budget' : 'activities'
    expect(buildQuestion(edit, original.id)).toBeUndefined()
  }
})

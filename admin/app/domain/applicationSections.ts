import type { FinancialConfig } from '@gcs-ssc-portal-portail/forms'
import { nanoid } from 'nanoid'
import { addFormField, applicationQuestionSchema, conditionPredicates, moveFormField, nestedGroups, surveySchema, uploadDefaults, wordLimits, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import type { FormRevision } from './production'

export type Definition = FormRevision['definition']
export type Page = Definition['pages'][number]
export type Question = Definition['questions'][number]
export type SectionAction = { kind: 'add' } | { kind: 'edit'; page: Page } | { kind: 'move'; index: number; delta: 1 | -1 }
export const kinds = ['text', 'textarea', 'yesNo', 'select', 'checkboxes', 'upload', 'date'] as const
export type Kind = typeof kinds[number]
export const languages = ['en', 'fr'] as const
export const blank = () => ({ en: '', fr: '' })
export const choice = () => ({ value: 'c_' + nanoid(), label: blank() })
export const fileTypes = ['.doc', '.docx', '.odt', '.pdf', '.xls', '.xlsx', '.zip']
export const pageIds = (page: Page) => [page, ...nestedGroups(page.groups)].flatMap(node => node.questionIds)

export function answerKind(question: Question) {
  if (question.type === 'select' && question.options.length === 2 && yesNoOptions().every((item, index) => {
    const option = question.options[index]
    return option?.value === item.value && languages.every(language => option.label[language] === item.label[language])
  })) return 'yesNo'
  return question.type === 'multiselect' ? 'checkboxes' : kinds.find(kind => kind === question.type)
}

export function questionDraft(question?: Question) {
  const kind = question && answerKind(question)
  return {
    label: { ...(question?.label ?? blank()) }, hint: { ...(question?.hint ?? blank()) },
    optional: question ? question.required ? 'no' : 'yes' : '',
    kind, words: String(question?.type === 'textarea' ? question.wordLimit ?? wordLimits.textarea : wordLimits.textarea),
    options: question && 'options' in question && kind !== 'yesNo'
      ? question.options.map(item => ({ value: item.value, label: { ...item.label } })) : [choice(), choice()],
  }
}
type Draft = ReturnType<typeof questionDraft>
export function validPrompt(draft: Draft) {
  return ['yes', 'no'].includes(draft.optional) && languages.every(key => draft.label[key].trim() && draft.label[key].length <= 200
    && draft.hint[key].length <= 1000) && Boolean(draft.hint.en.trim()) === Boolean(draft.hint.fr.trim())
}

export function buildQuestion(draft: Draft, id: string, previous?: Question) {
  const { kind, label, optional, options, words, hint } = draft
  if (!kind || !validPrompt(draft)) return
  if (kind === 'textarea' && !/^[1-9]\d*$/.test(words)) return
  const same = previous && answerKind(previous) === kind
  const base = { visibleWhen: previous?.visibleWhen, id, label: { ...label }, required: optional === 'no', hint: hint.en.trim() ? { ...hint } : undefined }
  if (same && (previous.type === 'text' || previous.type === 'upload' || kind === 'yesNo'
    || previous.type === 'textarea' && previous.wordLimit === undefined)) {
    return { ...previous, ...base }
  }
  const settings = {
    text: { wordLimit: wordLimits.text },
    textarea: { wordLimit: Number(words) },
    yesNo: { type: 'select', options: yesNoOptions(), presentation: 'radio' },
    select: { options },
    checkboxes: { type: previous?.type === 'multiselect' ? 'multiselect' : 'checkboxes', options },
    upload: { ...uploadDefaults, accept: fileTypes },
    date: {},
  }
  const parsed = applicationQuestionSchema.safeParse({ ...(same ? previous : { type: kind }), ...settings[kind], ...base })
  return parsed.success ? parsed.data : undefined
}

export function ordered(definition: Definition, pages: Page[]) {
  const byId = new Map(definition.questions.map(item => [item.id, item]))
  return { ...definition, pages, questions: pages.flatMap(pageIds).flatMap(id => byId.get(id) ?? []) }
}

export function saveQuestion(definition: Definition, pageId: string, question: Question) {
  if (definition.questions.some(item => item.id === question.id)) {
    return { ...definition, questions: definition.questions.map(item => item.id === question.id ? question : item) }
  }
  const target = definition.pages.find(page => page.id === pageId)
  const kind = answerKind(question)
  if (!target || !kind) throw new RangeError('Invalid application question or page')
  const added = addFormField({
    definition: { ...definition, pages: [target] }, type: kind === 'yesNo' ? 'select' : kind,
    nextQuestionSequence: 1, makeQuestionId: () => question.id,
  })
  const pages = definition.pages.map(page => page.id === pageId ? added.definition.pages[0] ?? page : page)
  return ordered({ ...definition, questions: [...definition.questions, question] }, pages)
}

export function moveSection(definition: Definition, index: number, delta: 1 | -1) {
  const pages = [...definition.pages]
  const page = pages[index]
  if (!page || !pages[index + delta]) return definition
  pages.splice(index, 1)
  pages.splice(index + delta, 0, page)
  return ordered(definition, pages)
}

export function moveQuestion(definition: Definition, questionId: string, delta: 1 | -1) {
  return moveFormField({ definition, questionId, direction: delta === 1 ? 'down' : 'up' })
}

export function dependency(definition: Definition) {
  const { pages, questions, submissionTitleQuestionId } = definition
  const earlier = new Set<string>()
  const missing = (condition: Question['visibleWhen']) => conditionPredicates(condition).find(item => !earlier.has(item.questionId))?.questionId
  if (submissionTitleQuestionId && !questions.some(item => item.id === submissionTitleQuestionId)) return submissionTitleQuestionId
  for (const [index, page] of pages.entries()) {
    for (const node of [page, ...nestedGroups(page.groups)]) {
      if ('visibleWhen' in node && missing(node.visibleWhen)) return node.id + ' → ' + missing(node.visibleWhen)
      for (const id of node.questionIds) {
        const question = questions.find(item => item.id === id)
        const source = missing(question?.visibleWhen)
        if (source) return id + ' → ' + source
        earlier.add(id)
      }
    }
    for (const branch of page.branches) {
      const source = missing(branch.when)
      if (source) return page.id + ' → ' + source
    }
    for (const target of [page.next, ...page.branches.map(item => item.destination)]) {
      if (target?.kind === 'page' && pages.findIndex(item => item.id === target.pageId) <= index) return page.id + ' → ' + target.pageId
    }
  }
  if (!questions.length) return
  const result = surveySchema.safeParse(definition)
  if (!result.success && result.error.issues.some(issue => issue.path[0] !== 'designer' && issue.path[0] !== 'title'))
    return definition.title.en
}

export const additionalTypes = ['currency', 'address', 'contact', 'attestation', 'multiselect', 'repeat', 'claim', 'forecast'] as const
export type AdditionalType = typeof additionalTypes[number]

export function addToSection(definition: Definition, sectionId: string, type: AdditionalType, financial?: FinancialConfig) {
  const target = definition.pages.find(item => item.id === sectionId)
  if (!target || (!financial && (type === 'claim' || type === 'forecast'))) return
  const added = addFormField({
    definition: { ...definition, pages: [target] }, type, financialConfig: financial,
    nextQuestionSequence: 1, makeQuestionId: () => 'q_' + nanoid(),
  })
  const pages = definition.pages.map(item => item.id === sectionId ? added.definition.pages[0] ?? item : item)
  return { definition: ordered(added.definition, pages), id: added.questionId }
}

import type { FinancialConfig } from '@gcs-ssc-portal-portail/forms'
import { nanoid } from 'nanoid'
import { addFormField, applicationQuestionSchema, calculationSegments, computedSourceAllowed, conditionPredicates, moveFormField, nestedGroups, questionSchema, uploadDefaults, wordLimits, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import { designerLayout } from '../../../shared/forms/designer-layout'
import { validGrantSettings } from './grantSettings'
import type { GrantSettings } from './grantSettings'
import { builderIssues } from './builderValidation'
import type { FormRevision } from './production'

export type Definition = FormRevision['definition']
export type Page = Definition['pages'][number]
export type Question = Definition['questions'][number]
export type SectionAction = { kind: 'add' } | { kind: 'edit'; page: Page } | { kind: 'move'; index: number; delta: 1 | -1 }
export const kinds = ['text', 'textarea', 'email', 'number', 'yesNo', 'select', 'radio', 'dropdown', 'multiselect', 'checkboxes', 'date', 'currency', 'address', 'contact', 'attestation', 'repeat', 'table', 'activities', 'budget', 'computed', 'upload'] as const
export type Kind = typeof kinds[number]
export const languages = ['en', 'fr'] as const
export const blank = () => ({ en: '', fr: '' })
export const choice = () => ({ value: 'c_' + nanoid(), label: blank() })
const fileTypes = ['.doc', '.docx', '.odt', '.pdf', '.xls', '.xlsx', '.zip']
export const pageIds = (page: Page) => [page, ...nestedGroups(page.groups)].flatMap(node => node.questionIds)

export function answerKind(question: Question) {
  if (question.type === 'select' && question.presentation === 'radio' && question.options.length === 2 && yesNoOptions().every((item, index) => {
    const option = question.options[index]
    return option?.value === item.value && languages.every(language => option.label[language] === item.label[language])
  })) return 'yesNo'
  if (question.type === 'select') return question.presentation ?? 'select'
  return kinds.find(kind => kind === question.type)
}

type Column = Extract<Question, { type: 'table' }>['columns'][number]
export const newColumn = (): Column => ({ id: 'col_' + nanoid(), label: blank(), required: false, type: 'text' })
export const answerPart = (before = blank(), sourceId = '') => ({ key: nanoid(), before, sourceId })

function calculation(template: ReturnType<typeof blank>) {
  const en = calculationSegments(template.en)
  const fr = calculationSegments(template.fr)
  const parts = en.parts.map((part, index) => answerPart({ en: part.before, fr: fr.parts[index]!.before }, part.sourceId))
  return { parts: parts.length ? parts : [answerPart()], suffix: { en: en.suffix, fr: fr.suffix } }
}

export function earlierAnswers(definition: Definition, pageId: string, editingId?: string) {
  const layout = designerLayout(definition)
  const page = definition.pages.find(item => item.id === pageId)
  const sources = layout.sources(editingId ?? pageId)
  if (!editingId && page) {
    const byId = new Map(definition.questions.map(item => [item.id, item]))
    sources.push(...page.questionIds.flatMap(id => byId.get(id) ?? []))
  }
  return sources.filter(computedSourceAllowed)
}

function grantDraft(question?: Question): GrantSettings | undefined {
  if (question?.type === 'budget') return { type: question.type, config: question.config }
  if (question?.type === 'activities') return { type: question.type, config: question.config }
}

export function questionDraft(question?: Question) {
  if (question && ['activities', 'budget', 'table'].includes(question.type)) question = questionSchema.parse(question)
  const kind = question && answerKind(question)
  const upload = question?.type === 'upload' ? question : undefined
  return {
    grant: grantDraft(question),
    columns: question?.type === 'table' ? question.columns : [newColumn()],
    maxRows: String(question?.type === 'table' ? question.maxRows : 20),
    totals: String(question?.type === 'table' ? question.totals ?? 'none' : 'none'),
    calculation: calculation(question?.type === 'computed' ? question.template : blank()),
    currency: String(question?.type === 'currency' ? question.currency : 'CAD'),
    maxItems: String(question?.type === 'repeat' ? question.maxItems : 3),
    maxFiles: String(upload?.maxFiles ?? uploadDefaults.maxFiles),
    maxBytes: String(upload?.maxBytes ?? uploadDefaults.maxBytes),
    accept: (upload ? upload.accept ?? [] : fileTypes).join(', '),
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

function fieldType(kind: Kind) {
  return kind === 'yesNo' || kind === 'radio' || kind === 'dropdown' ? 'select' : kind
}

export function buildQuestion(draft: Draft, id: string, previous?: Question) {
  const { kind, label, optional, options, words, hint } = draft
  if (!kind || !validPrompt(draft)) return
  if (kind === 'textarea' && !/^[1-9]\d*$/.test(words)) return
  const type = fieldType(kind)
  const base = { visibleWhen: previous?.visibleWhen, id, label: { ...label }, required: kind !== 'computed' && optional === 'no', hint: hint.en.trim() ? { ...hint } : undefined }
  const original = previous?.type === type ? previous : undefined
  if (original?.type === 'text' || original?.type === 'textarea' && original.wordLimit === undefined)
    return { ...original, ...base }
  const upload = original?.type === 'upload' ? original : undefined
  if (kind === 'upload' && ![draft.maxFiles, draft.maxBytes].every(value => /^[1-9]\d*$/.test(value))) return
  if (kind === 'repeat' && !/^[1-9]\d*$/.test(draft.maxItems)) return
  if (kind === 'table' && !/^[1-9]\d*$/.test(draft.maxRows)) return
  if ((kind === 'budget' || kind === 'activities') && (draft.grant?.type !== kind || !validGrantSettings(draft.grant))) return
  const { parts, suffix } = draft.calculation
  const template = blank()
  for (const language of languages)
    template[language] = parts.map(part => part.before[language] + '{{' + part.sourceId + '}}').join('') + suffix[language]
  const sourceIds = [...new Set(parts.map(part => part.sourceId))]
  const settings = {
    email: {}, number: {},
    table: { columns: draft.columns, maxRows: Number(draft.maxRows), totals: draft.totals },
    activities: { config: draft.grant?.config }, budget: { config: draft.grant?.config },
    computed: { template, sourceIds },
    text: { wordLimit: wordLimits.text },
    textarea: { wordLimit: Number(words) },
    yesNo: { options: yesNoOptions(), presentation: 'radio' },
    select: { options, presentation: undefined },
    radio: { options, presentation: 'radio' },
    dropdown: { options, presentation: 'dropdown' },
    multiselect: { options },
    checkboxes: { options },
    currency: { currency: draft.currency },
    repeat: { maxItems: Number(draft.maxItems) },
    upload: {
      maxFiles: upload && draft.maxFiles === String(uploadDefaults.maxFiles) && upload.maxFiles === undefined ? undefined : Number(draft.maxFiles),
      maxBytes: upload && draft.maxBytes === String(uploadDefaults.maxBytes) && upload.maxBytes === undefined ? undefined : Number(draft.maxBytes),
      accept: draft.accept.trim() ? draft.accept.split(',').map(value => value.trim()) : upload?.accept ? [] : undefined,
    },
    date: {}, address: {}, contact: {}, attestation: {},
  }
  const schema = upload && !upload.accept?.length ? questionSchema : applicationQuestionSchema
  const parsed = schema.safeParse({ ...original, type, ...settings[kind], ...base })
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
  let first = true
  function nextId() {
    if (!first) return 'q_' + nanoid()
    first = false
    return question.id
  }
  const added = addFormField({
    definition: { ...definition, pages: [target] }, type: fieldType(kind),
    nextQuestionSequence: 1, makeQuestionId: nextId,
  })
  const pages = definition.pages.map(page => page.id === pageId ? added.definition.pages[0] ?? page : page)
  return ordered({ ...definition, questions: added.definition.questions.map(item => item.id === question.id ? question : item) }, pages)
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
  if (submissionTitleQuestionId && !questions.some(item => item.id === submissionTitleQuestionId)) return submissionTitleQuestionId
  const [issue] = builderIssues(definition, 'section')
  if (!issue) return
  const earlier = new Set<string>()
  const missing = (condition: Question['visibleWhen']) => conditionPredicates(condition).find(item => !earlier.has(item.questionId))?.questionId
  for (const [index, page] of pages.entries()) {
    for (const node of [page, ...nestedGroups(page.groups)]) {
      if ('visibleWhen' in node && missing(node.visibleWhen)) return node.id + ' → ' + missing(node.visibleWhen)
      for (const id of node.questionIds) {
        const question = questions.find(item => item.id === id)
        const source = missing(question?.visibleWhen)
        if (source) return id + ' → ' + source
        if (question?.type === 'computed') {
          const missingSource = question.sourceIds.find(sourceId => !earlier.has(sourceId))
          if (missingSource) return id + ' → ' + missingSource
        }
        if (question && 'rules' in question) {
          for (const rule of question.rules ?? []) {
            if (rule.kind !== 'required') continue
            const ruleSource = missing(rule.when)
            if (ruleSource) return id + ' → ' + ruleSource
          }
        }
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
  const [collection, index] = issue.path
  if (typeof index === 'number' && (collection === 'questions' || collection === 'pages')) {
    const id = definition[collection][index]?.id
    if (id) return id
  }
  return definition.title.en.trim() || definition.title.fr.trim() || pages[0]?.id || 'form'
}

export const additionalTypes = ['claim', 'forecast'] as const
export type AdditionalType = typeof additionalTypes[number]

export function addToSection(definition: Definition, sectionId: string, type: AdditionalType, financial?: FinancialConfig) {
  const target = definition.pages.find(item => item.id === sectionId)
  if (!target || !financial) return
  const added = addFormField({
    definition: { ...definition, pages: [target] }, type, financialConfig: financial,
    nextQuestionSequence: 1, makeQuestionId: () => 'q_' + nanoid(),
  })
  const pages = definition.pages.map(item => item.id === sectionId ? added.definition.pages[0] ?? item : item)
  return { definition: ordered(added.definition, pages), id: added.questionId }
}

import { z } from 'zod'
import { financialSource, rawFormSeeds, seedSavedAt } from '../data/forms'
import { designerSurveySchema, financialConfigurationReady } from '../survey'
import type { AdvancedGroup, FinancialConfig, SurveyDefinition, SurveyQuestion } from '../survey'

export const fieldKinds = ['text', 'textarea', 'select', 'repeat', 'claim', 'forecast'] as const
export type FieldKind = typeof fieldKinds[number]
export const maximumForms = 12
export const maximumFields = 50
export const maximumPublishedRevisions = 50

const fieldKindSchema = z.enum(fieldKinds)
const formIdSchema = z.string().regex(/^form-[a-z0-9-]+$/).max(64).brand<'FormId'>()
const instantSchema = z.iso.datetime({ offset: true })
const sequenceSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const draftSchema = z.object({ sequence: sequenceSchema, savedAt: instantSchema, definition: designerSurveySchema }).strict()
const publishedSchema = z.object({ number: sequenceSchema, publishedAt: instantSchema, definition: designerSurveySchema }).strict()
const recordSchema = z.object({
  id: formIdSchema, financialSourceId: z.literal(financialSource.id), nextQuestionSequence: sequenceSchema,
  draft: draftSchema, published: z.array(publishedSchema).max(maximumPublishedRevisions),
}).strict()

export type FormId = z.infer<typeof formIdSchema>
export type PublishedRevision = z.infer<typeof publishedSchema>
export type FormRecord = z.infer<typeof recordSchema>
export type DefinitionIssue = { path: (string | number)[]; code: 'schema' | 'financial' | 'identity' | 'limit'; message: string }
export type DefinitionResult = { kind: 'valid'; definition: SurveyDefinition } | { kind: 'invalid'; issues: DefinitionIssue[] }

const text = (en: string, fr: string) => ({ en, fr })
const clone = <T>(value: T): T => structuredClone(value)
const issue = (path: (string | number)[], code: DefinitionIssue['code'], message: string): DefinitionIssue => ({ path, code, message })

function freezePublished<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezePublished)
    Object.freeze(value)
  }
  return value
}

function sourceMatches(config: FinancialConfig): boolean {
  if (config.currency !== financialSource.currency || config.agreementValue !== financialSource.agreementValue
    || config.alreadyClaimed !== financialSource.alreadyClaimed || config.asOf !== financialSource.asOf
    || config.periodStart !== financialSource.periodStart) return false
  return config.categories.every(category => {
    const sourceCategory = financialSource.categories.find(value => value.id === category.id)
    return sourceCategory && category.label.en === sourceCategory.label.en && category.label.fr === sourceCategory.label.fr
      && category.subsections.every(subsection => {
        const sourceSubsection = sourceCategory.subsections.find(value => value.id === subsection.id)
        return sourceSubsection && subsection.label.en === sourceSubsection.label.en && subsection.label.fr === sourceSubsection.label.fr
          && subsection.allocatedAmount === sourceSubsection.allocatedAmount && subsection.alreadyClaimed === sourceSubsection.alreadyClaimed
          && !subsection.lineItems?.length
      })
  })
}

export function validateDefinition(input: unknown): DefinitionResult {
  const parsed = designerSurveySchema.safeParse(input)
  if (!parsed.success) return { kind: 'invalid', issues: parsed.error.issues.map(value => issue(
    value.path.filter((part): part is string | number => typeof part === 'string' || typeof part === 'number'), 'schema', value.message,
  )) }
  const definition = parsed.data
  const issues: DefinitionIssue[] = []
  if (definition.questions.length > maximumFields) issues.push(issue(['questions'], 'limit', `This demo supports at most ${maximumFields} fields.`))
  if (definition.pages.length !== 1 || definition.pages.some(page => page.branches.length || page.next))
    issues.push(issue(['pages'], 'schema', 'This demo supports one page without page branches.'))
  const groups = definition.pages.flatMap(page => page.groups)
  groups.forEach((group, index) => {
    if (!group.repeatFor || group.groups.length || group.visibleWhen || !group.questionIds.length)
      issues.push(issue(['pages', 0, 'groups', index], 'schema', 'Use one top-level repeating group with ordinary child fields.'))
    if (group.questionIds.some(id => !definition.questions.some(question => question.id === id && ['text', 'textarea', 'select'].includes(question.type))))
      issues.push(issue(['pages', 0, 'groups', index], 'schema', 'Repeating groups support ordinary text or choice fields.'))
  })
  definition.questions.forEach((question, index) => {
    if (!fieldKindSchema.safeParse(question.type).success || 'rules' in question && question.rules?.length
      || question.type === 'select' && question.dependsOn)
      issues.push(issue(['questions', index], 'schema', 'This field configuration is outside the supported demo catalogue.'))
    const condition = question.visibleWhen
    if (condition && (condition.match !== 'all' || condition.conditions.length !== 1
      || condition.conditions.some(predicate => predicate.operator !== 'equals'
        || !definition.questions.some(source => source.id === predicate.questionId && source.type === 'select'))))
      issues.push(issue(['questions', index, 'visibleWhen'], 'schema', 'Use an earlier single-choice equality condition.'))
    if (question.type === 'repeat' && (groups.filter(group => group.repeatFor === question.id).length !== 1
      || !definition.pages.some(page => page.questionIds.includes(question.id))))
      issues.push(issue(['questions', index], 'schema', 'Every repeat field requires one top-level repeating group.'))
    if (question.type === 'claim' || question.type === 'forecast') {
      if (!financialConfigurationReady(question)) issues.push(issue(['questions', index, 'config'], 'financial', 'Choose at least one complete budget combination.'))
      if (!sourceMatches(question.config)) issues.push(issue(['questions', index, 'config'], 'financial', 'Keep the captured GCS financial source values unchanged.'))
    }
  })
  return issues.length ? { kind: 'invalid', issues } : { kind: 'valid', definition }
}

const questionSequence = (definition: SurveyDefinition): number[] => definition.questions.flatMap(question => {
  const match = /^q_(\d+)$/.exec(question.id)
  return match?.[1] ? [Number(match[1])] : []
})

const envelopeSchema = z.object({ version: z.literal(1), forms: z.array(recordSchema).min(1).max(maximumForms) }).strict().superRefine((state, context) => {
  if (new Set(state.forms.map(record => record.id)).size !== state.forms.length)
    context.addIssue({ code: 'custom', path: ['forms'], message: 'Form IDs must be unique.' })
  state.forms.forEach((record, recordIndex) => {
    const definitions = [record.draft.definition, ...record.published.map(revision => revision.definition)]
    const usedSequences = definitions.flatMap(questionSequence)
    if (usedSequences.some(sequence => !Number.isSafeInteger(sequence) || sequence >= record.nextQuestionSequence))
      context.addIssue({ code: 'custom', path: ['forms', recordIndex, 'nextQuestionSequence'], message: 'Question identity sequence must exceed current and historical IDs.' })
    record.published.forEach((revision, index) => {
      if (revision.number !== index + 1) context.addIssue({ code: 'custom', path: ['forms', recordIndex, 'published', index, 'number'], message: 'Published revisions must remain ordered.' })
    })
    definitions.forEach(definition => {
      const validation = validateDefinition(definition)
      if (validation.kind === 'invalid') context.addIssue({ code: 'custom', path: ['forms', recordIndex], message: 'Saved form configuration is invalid.' })
    })
  })
})
export type FormsEnvelope = z.infer<typeof envelopeSchema>

export function parseFormsState(input: unknown): { kind: 'valid'; state: FormsEnvelope } | { kind: 'invalid' } {
  const parsed = envelopeSchema.safeParse(input)
  if (!parsed.success) return { kind: 'invalid' }
  parsed.data.forms.forEach(record => record.published.forEach(freezePublished))
  return { kind: 'valid', state: parsed.data }
}

export function createFormsState(): FormsEnvelope {
  const state = envelopeSchema.parse({ version: 1, forms: rawFormSeeds.map(seed => ({
    id: seed.id, financialSourceId: financialSource.id, nextQuestionSequence: seed.nextQuestionSequence,
    draft: { sequence: 1, savedAt: seedSavedAt, definition: clone(seed.definition) },
    published: [{ number: 1, publishedAt: seedSavedAt, definition: clone(seed.definition) }],
  })) })
  state.forms.forEach(record => record.published.forEach(freezePublished))
  return state
}

type SaveOptions = { record: FormRecord; definition: unknown; nextQuestionSequence: number; at: string }
export function saveFormDraft({ record, definition, nextQuestionSequence, at }: SaveOptions): { kind: 'saved'; record: FormRecord } | { kind: 'invalid'; issues: DefinitionIssue[] } {
  const validation = validateDefinition(definition)
  if (validation.kind === 'invalid') return validation
  const issues: DefinitionIssue[] = []
  if (!instantSchema.safeParse(at).success) issues.push(issue(['savedAt'], 'schema', 'Use a valid save timestamp.'))
  if (record.draft.sequence >= Number.MAX_SAFE_INTEGER) issues.push(issue(['draft', 'sequence'], 'limit', 'This draft has reached its save sequence limit.'))
  const usedSequences = [validation.definition, ...record.published.map(revision => revision.definition)].flatMap(questionSequence)
  if (!sequenceSchema.safeParse(nextQuestionSequence).success || nextQuestionSequence < record.nextQuestionSequence
    || usedSequences.some(sequence => !Number.isSafeInteger(sequence) || sequence >= nextQuestionSequence))
    issues.push(issue(['nextQuestionSequence'], 'identity', 'Question IDs cannot be reused or renumbered after publication.'))
  if (issues.length) return { kind: 'invalid', issues }
  const saved = clone(record)
  saved.nextQuestionSequence = nextQuestionSequence
  saved.draft = { sequence: record.draft.sequence + 1, savedAt: at, definition: clone(validation.definition) }
  saved.published.forEach(freezePublished)
  return { kind: 'saved', record: saved }
}

export function publishFormRevision(options: SaveOptions): { kind: 'published'; record: FormRecord; revision: PublishedRevision } | { kind: 'invalid'; issues: DefinitionIssue[] } {
  if (options.record.published.length >= maximumPublishedRevisions)
    return { kind: 'invalid', issues: [issue(['published'], 'limit', `This demo retains at most ${maximumPublishedRevisions} published revisions.`)] }
  const saved = saveFormDraft(options)
  if (saved.kind === 'invalid') return saved
  const revision = freezePublished({ number: options.record.published.length + 1, publishedAt: options.at, definition: clone(saved.record.draft.definition) })
  return { kind: 'published', record: { ...saved.record, published: [...saved.record.published, revision] }, revision }
}

export function createLocalForm({ forms, at }: { forms: FormRecord[]; at: string }): FormRecord {
  if (forms.length >= maximumForms) throw new RangeError('The local form catalogue is full.')
  let sequence = 1
  while (forms.some(record => record.id === `form-local-${sequence}`)) sequence++
  const title = text('Untitled form', 'Formulaire sans titre')
  return recordSchema.parse({
    id: `form-local-${sequence}`, financialSourceId: financialSource.id, nextQuestionSequence: 2,
    draft: { sequence: 1, savedAt: at, definition: {
      schemaVersion: 6, title, attachments: { enabled: true },
      questions: [{ id: 'q_1', type: 'text', label: text('New question', 'Nouvelle question'), required: false, maxLength: 200 }],
      pages: [{ id: 'details', title: clone(title), questionIds: ['q_1'], groups: [], branches: [] }],
    } }, published: [],
  })
}

export function createFinancialConfig({ scope, cadence, balanceEnforcement }: { scope: 'all' | 'staff' | 'supplies'; cadence: 'monthly' | 'quarterly'; balanceEnforcement: 'mandatory' | 'advisory' }): FinancialConfig {
  return {
    currency: financialSource.currency, agreementValue: financialSource.agreementValue,
    alreadyClaimed: financialSource.alreadyClaimed, asOf: financialSource.asOf, periodStart: financialSource.periodStart,
    cadence, balanceEnforcement,
    categories: financialSource.categories.map(category => ({ ...clone(category), subsections: category.subsections.filter(entry => scope === 'all' || entry.id === scope).map(clone) })),
  }
}

export function addFormField({ definition, nextQuestionSequence, type }: { definition: SurveyDefinition; nextQuestionSequence: number; type: FieldKind }): { definition: SurveyDefinition; questionId: string; nextQuestionSequence: number } {
  const value = clone(definition)
  const count = type === 'repeat' ? 2 : 1
  if (value.questions.length + count > maximumFields) throw new RangeError('The local form has reached its field limit.')
  let sequence = nextQuestionSequence
  const used = new Set(value.questions.map(question => question.id))
  const nextId = () => {
    while (used.has(`q_${sequence}`)) sequence++
    const id = `q_${sequence++}`
    used.add(id)
    return id
  }
  const id = nextId()
  const base = { id, label: text('New question', 'Nouvelle question'), required: false }
  let question: SurveyQuestion
  switch (type) {
    case 'text': question = { ...base, type, maxLength: 200 }; break
    case 'textarea': question = { ...base, type, maxLength: 2000 }; break
    case 'select': question = { ...base, type, options: [{ value: 'yes', label: text('Yes', 'Oui') }, { value: 'no', label: text('No', 'Non') }] }; break
    case 'repeat': {
      question = { ...base, type, maxItems: 3 }
      const childId = nextId()
      value.questions.push({ id: childId, type: 'text', label: text('Entry name', 'Nom de l’entrée'), required: true, maxLength: 200 })
      value.pages = value.pages.map((page, index) => index ? page : { ...page, groups: [...page.groups, {
        id: `group_${id}`, title: text('Entry {{item}}', 'Entrée {{item}}'), repeatFor: id, questionIds: [childId], groups: [],
      }] })
      break
    }
    case 'claim': case 'forecast': question = { ...base, type, config: createFinancialConfig({ scope: 'all', cadence: 'monthly', balanceEnforcement: 'mandatory' }) }; break
    default: { const exhaustive: never = type; throw new Error(`Unsupported field kind: ${exhaustive}`) }
  }
  value.questions.push(question)
  value.pages = value.pages.map((page, index) => index ? page : { ...page, questionIds: [...page.questionIds, id] })
  return { definition: orderFields(value), questionId: id, nextQuestionSequence: sequence }
}

const nestedGroups = (groups: AdvancedGroup[]): AdvancedGroup[] => groups.flatMap(group => [group, ...nestedGroups(group.groups)])
function orderFields(definition: SurveyDefinition): SurveyDefinition {
  const order = definition.pages.flatMap(page => [...page.questionIds, ...nestedGroups(page.groups).flatMap(group => group.questionIds)])
  definition.questions.sort((left, right) => order.indexOf(left.id) - order.indexOf(right.id))
  return definition
}

export function moveFormField({ definition, questionId, direction }: { definition: SurveyDefinition; questionId: string; direction: 'up' | 'down' }): SurveyDefinition {
  const value = clone(definition)
  const containers = value.pages.flatMap(page => [page.questionIds, ...nestedGroups(page.groups).map(group => group.questionIds)])
  const container = containers.find(ids => ids.includes(questionId))
  if (!container) return value
  const index = container.indexOf(questionId)
  const target = index + (direction === 'up' ? -1 : 1)
  const previous = container[index]
  const next = container[target]
  if (previous === undefined || next === undefined) return value
  container[index] = next
  container[target] = previous
  return orderFields(value)
}

export function removeFormField({ definition, questionId }: { definition: SurveyDefinition; questionId: string }): { kind: 'removed'; definition: SurveyDefinition } | { kind: 'referenced'; questionIds: string[] } | { kind: 'lastField' } {
  const removed = new Set([questionId])
  const groups = definition.pages.flatMap(page => nestedGroups(page.groups))
  groups.filter(group => group.repeatFor === questionId).forEach(group => {
    for (const child of [group, ...nestedGroups(group.groups)]) child.questionIds.forEach(id => removed.add(id))
  })
  const dependents = definition.questions.filter(question => !removed.has(question.id)
    && question.visibleWhen?.conditions.some(predicate => removed.has(predicate.questionId)))
  if (dependents.length) return { kind: 'referenced', questionIds: dependents.map(question => question.id) }
  if (groups.some(group => group.questionIds.includes(questionId) && group.questionIds.length === 1
    && group.repeatFor && !removed.has(group.repeatFor))) return { kind: 'lastField' }
  if (definition.questions.every(question => removed.has(question.id))) return { kind: 'lastField' }
  const value = clone(definition)
  value.questions = value.questions.filter(question => !removed.has(question.id))
  const retainGroups = (items: AdvancedGroup[]): AdvancedGroup[] => items.filter(group => !group.repeatFor || !removed.has(group.repeatFor))
    .map(group => ({ ...group, questionIds: group.questionIds.filter(id => !removed.has(id)), groups: retainGroups(group.groups) }))
  value.pages = value.pages.map(page => ({ ...page, questionIds: page.questionIds.filter(id => !removed.has(id)), groups: retainGroups(page.groups) }))
  return { kind: 'removed', definition: value }
}

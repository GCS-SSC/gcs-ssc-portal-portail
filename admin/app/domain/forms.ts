import { z } from 'zod'
import { extensionFormOpportunityId, extensionFormSection, extensionFormSeeds, financialSourceFor, manualFormSection, rawFormSeeds, seedSavedAt } from '../data/forms'
import { conditionPredicates, designerSurveySchema, financialConfigurationReady } from '../survey'
import type { AdvancedGroup, FinancialConfig, SurveyDefinition, SurveyQuestion } from '../survey'

export const fieldKinds = ['text', 'textarea', 'select', 'multiselect', 'checkboxes', 'date', 'currency', 'address', 'contact', 'attestation', 'upload', 'repeat', 'claim', 'forecast'] as const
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
const collaborationSchema = z.strictObject({
  collaborators: z.array(z.string().min(1)).min(1).max(50),
  editorId: z.string().min(1).optional(),
}).refine(value => !value.editorId || value.collaborators.includes(value.editorId))
export type FormCollaboration = z.infer<typeof collaborationSchema>

const recordSchema = z.object({
  collaboration: collaborationSchema.optional(),
  id: formIdSchema, financialSourceId: z.string().min(1), nextQuestionSequence: sequenceSchema,
  opportunityId: z.string().min(1).optional(), sectionId: z.string().min(1).optional(), draft: draftSchema, published: z.array(publishedSchema).max(maximumPublishedRevisions),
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

function sourceMatches(config: FinancialConfig, financialSource: ReturnType<typeof financialSourceFor>): boolean {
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

export function validateDefinition(input: unknown, agencyId = 'agency-manual'): DefinitionResult {
  const parsed = designerSurveySchema.safeParse(input)
  if (!parsed.success) return { kind: 'invalid', issues: parsed.error.issues.map(value => issue(
    value.path.filter((part): part is string | number => typeof part === 'string' || typeof part === 'number'), 'schema', value.message,
  )) }
  const definition = parsed.data
  const issues: DefinitionIssue[] = []
  if (questionSequence(definition).some(sequence => !Number.isSafeInteger(sequence) || sequence >= Number.MAX_SAFE_INTEGER))
    issues.push(issue(['questions'], 'identity', 'Question IDs exceed the available local sequence.'))
  if (definition.questions.length > maximumFields) issues.push(issue(['questions'], 'limit', `This demo supports at most ${maximumFields} fields.`))
  const groups = definition.pages.flatMap(page => page.groups)
  definition.pages.forEach((page, pageIndex) => {
    page.groups.forEach((group, index) => {
      if (group.repeatFor && (!group.questionIds.length || group.groups.length))
        issues.push(issue(['pages', pageIndex, 'groups', index], 'schema', 'Keep at least one field and no subsections in a repeating group.'))
    })
  })
  definition.questions.forEach((question, index) => {
    if (!fieldKindSchema.safeParse(question.type).success || question.type === 'select' && question.dependsOn)
      issues.push(issue(['questions', index], 'schema', 'This field configuration is outside the supported demo catalogue.'))
    if (question.type === 'repeat' && (groups.filter(group => group.repeatFor === question.id).length !== 1
      || !definition.pages.some(page => page.questionIds.includes(question.id))))
      issues.push(issue(['questions', index], 'schema', 'Every repeat field requires one top-level repeating group.'))
    if (question.type === 'claim' || question.type === 'forecast') {
      if (!financialConfigurationReady(question)) issues.push(issue(['questions', index, 'config'], 'financial', 'Choose at least one complete budget combination.'))
      if (!sourceMatches(question.config, financialSourceFor(agencyId))) issues.push(issue(['questions', index, 'config'], 'financial', 'Keep the captured GCS financial source values unchanged.'))
    }
  })
  return issues.length ? { kind: 'invalid', issues } : { kind: 'valid', definition }
}

const questionSequence = (definition: SurveyDefinition): number[] => definition.questions.flatMap(question => {
  const match = /^q_(\d+)$/.exec(question.id)
  return match?.[1] ? [Number(match[1])] : []
})

const formSectionNameSchema = z.strictObject({
  en: z.string().trim().min(1).max(100),
  fr: z.string().trim().min(1).max(100),
})
const sectionSchema = z.strictObject({
  id: z.string().min(1), streamId: z.string().min(1), name: formSectionNameSchema,
})
export type FormSection = z.infer<typeof sectionSchema>

export function createFormSection({ sections, streamId, input }: {
  sections: readonly FormSection[]; streamId: string; input: unknown
}): FormSection | null {
  const name = formSectionNameSchema.safeParse(input)
  if (!name.success) return null
  const ids = new Set(sections.map(section => section.id))
  let sequence = 1
  while (ids.has(`section-local-${sequence}`)) sequence++
  return { id: `section-local-${sequence}`, streamId, name: name.data }
}

const organizationTypeSchema = z.strictObject({ id: z.string().min(1), name: formSectionNameSchema })
export type OrganizationType = z.infer<typeof organizationTypeSchema>

const envelopeSchema = (agencyId: string) => z.strictObject({
  version: z.literal(1), forms: z.array(recordSchema).max(maximumForms), sections: z.array(sectionSchema), organizationTypes: z.array(organizationTypeSchema).max(50).optional(),
}).superRefine((state, context) => {
  const sectionIds = new Set(state.sections.map(section => section.id))
  if (sectionIds.size !== state.sections.length)
    context.addIssue({ code: 'custom', path: ['sections'], message: 'Section IDs must be unique.' })
  if (new Set(state.forms.map(record => record.id)).size !== state.forms.length)
    context.addIssue({ code: 'custom', path: ['forms'], message: 'Form IDs must be unique.' })
  state.forms.forEach((record, recordIndex) => {
    if (record.financialSourceId !== financialSourceFor(agencyId).id)
      context.addIssue({ code: 'custom', path: ['forms', recordIndex, 'financialSourceId'], message: 'Form belongs to a different agency.' })
    const validAssociation = record.opportunityId
      ? record.sectionId === undefined
      : record.sectionId !== undefined && sectionIds.has(record.sectionId)
    if (!validAssociation)
      context.addIssue({ code: 'custom', path: ['forms', recordIndex], message: 'Associate the form with one opportunity or an existing section.' })
    const definitions = [record.draft.definition, ...record.published.map(revision => revision.definition)]
    const usedSequences = definitions.flatMap(questionSequence)
    if (usedSequences.some(sequence => !Number.isSafeInteger(sequence) || sequence >= record.nextQuestionSequence))
      context.addIssue({ code: 'custom', path: ['forms', recordIndex, 'nextQuestionSequence'], message: 'Question identity sequence must exceed current and historical IDs.' })
    record.published.forEach((revision, index) => {
      if (revision.number !== index + 1) context.addIssue({ code: 'custom', path: ['forms', recordIndex, 'published', index, 'number'], message: 'Published revisions must remain ordered.' })
    })
    definitions.forEach(definition => {
      const validation = validateDefinition(definition, agencyId)
      if (validation.kind === 'invalid') context.addIssue({ code: 'custom', path: ['forms', recordIndex], message: 'Saved form configuration is invalid.' })
    })
  })
})
export type FormsEnvelope = z.infer<ReturnType<typeof envelopeSchema>>

export function parseFormsState(input: unknown, agencyId = 'agency-manual'): { kind: 'valid'; state: FormsEnvelope } | { kind: 'invalid' } {
  // Catalogues saved before tenancy had no sections. Their forms belong to the manual stream.
  if (agencyId === 'agency-manual' && input && typeof input === 'object' && !('sections' in input)) {
    const legacy = z.strictObject({ version: z.literal(1), forms: z.array(recordSchema) }).safeParse(input)
    if (!legacy.success) return { kind: 'invalid' }
    input = {
      ...legacy.data, sections: [manualFormSection],
      forms: legacy.data.forms.map(record => record.opportunityId ? record : { ...record, sectionId: manualFormSection.id }),
    }
  }
  const parsed = envelopeSchema(agencyId).safeParse(input)
  if (!parsed.success) return { kind: 'invalid' }
  parsed.data.forms.forEach(record => record.published.forEach(freezePublished))
  return { kind: 'valid', state: parsed.data }
}

export function createFormsState(agencyId = 'agency-manual'): FormsEnvelope {
  const seeds = agencyId === 'agency-manual' ? rawFormSeeds
    : agencyId === 'agency-extension' ? extensionFormSeeds
    : []
  const sections = agencyId === 'agency-manual' ? [manualFormSection] : agencyId === 'agency-extension' ? [extensionFormSection] : []
  const state = envelopeSchema(agencyId).parse({ version: 1, sections, forms: seeds.map(seed => ({
    ...(seed.id === 'form-extension-application'
      ? { opportunityId: extensionFormOpportunityId }
      : { sectionId: sections[0]?.id }),
    id: seed.id, financialSourceId: financialSourceFor(agencyId).id, nextQuestionSequence: seed.nextQuestionSequence,
    draft: { sequence: 1, savedAt: seedSavedAt, definition: clone(seed.definition) },
    published: [{ number: 1, publishedAt: seedSavedAt, definition: clone(seed.definition) }],
  })) })
  state.forms.forEach(record => record.published.forEach(freezePublished))
  return state
}

type SaveOptions = { agencyId?: string; record: FormRecord; definition: unknown; nextQuestionSequence: number; at: string }
export function saveFormDraft({ agencyId = 'agency-manual', record, definition, nextQuestionSequence, at }: SaveOptions): { kind: 'saved'; record: FormRecord } | { kind: 'invalid'; issues: DefinitionIssue[] } {
  const validation = validateDefinition(definition, agencyId)
  if (validation.kind === 'invalid') return validation
  const issues: DefinitionIssue[] = []
  if (record.financialSourceId !== financialSourceFor(agencyId).id)
    issues.push(issue(['financialSourceId'], 'identity', 'Form belongs to a different agency.'))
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

export type FormAssociation = { opportunityId: string; sectionId?: never } | { sectionId: string; opportunityId?: never }

export function createLocalForm({ forms, at, imported, agencyId = 'agency-manual', association = { sectionId: manualFormSection.id } }: {
  forms: FormRecord[]; at: string; imported?: SurveyDefinition; agencyId?: string; association?: FormAssociation
}): FormRecord {
  if (forms.length >= maximumForms) throw new RangeError('The local form catalogue is full.')
  let sequence = 1
  const prefix = agencyId === 'agency-manual' ? 'form-local' : `form-local-${agencyId}`
  while (forms.some(record => record.id === `${prefix}-${sequence}`)) sequence++
  const title = text('Untitled form', 'Formulaire sans titre')
  return recordSchema.parse({
    id: `${prefix}-${sequence}`, ...association, financialSourceId: financialSourceFor(agencyId).id, nextQuestionSequence: imported ? Math.max(0, ...questionSequence(imported)) + 1 : 2,
    draft: { sequence: 1, savedAt: at, definition: imported ?? {
      schemaVersion: 6, title, designer: {},
      questions: [{ id: 'q_1', type: 'text', label: text('New question', 'Nouvelle question'), required: false, maxLength: 200 }],
      pages: [{ id: 'details', title: clone(title), questionIds: ['q_1'], groups: [], branches: [] }],
    } }, published: [],
  })
}

export function createFinancialConfig({ scope, cadence, balanceEnforcement, agencyId = 'agency-manual' }: { agencyId?: string; scope: 'all' | 'staff' | 'supplies'; cadence: 'monthly' | 'quarterly'; balanceEnforcement: 'mandatory' | 'advisory' }): FinancialConfig {
  const financialSource = financialSourceFor(agencyId)
  return {
    currency: financialSource.currency, agreementValue: financialSource.agreementValue,
    alreadyClaimed: financialSource.alreadyClaimed, asOf: financialSource.asOf, periodStart: financialSource.periodStart,
    cadence, balanceEnforcement,
    categories: financialSource.categories.map(category => ({ ...clone(category), subsections: category.subsections.filter(entry => scope === 'all' || entry.id === scope).map(clone) })),
  }
}

export function addFormField({ definition, nextQuestionSequence, type, agencyId }: { agencyId?: string; definition: SurveyDefinition; nextQuestionSequence: number; type: FieldKind }): { definition: SurveyDefinition; questionId: string; nextQuestionSequence: number } {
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
    case 'date': case 'address': case 'contact': case 'attestation': case 'upload':
      question = { ...base, type }; break
    case 'currency': question = { ...base, type, currency: 'CAD' }; break
    case 'multiselect': case 'checkboxes': case 'select': question = { ...base, type, ...(type === 'select' ? { presentation: 'dropdown' as const } : {}), options: [{ value: 'yes', label: text('Yes', 'Oui') }, { value: 'no', label: text('No', 'Non') }] }; break
    case 'repeat': {
      question = { ...base, type, maxItems: 3 }
      const childId = nextId()
      value.questions.push({ id: childId, type: 'text', label: text('Entry name', 'Nom de l’entrée'), required: true, maxLength: 200 })
      value.pages = value.pages.map((page, index) => index ? page : { ...page, groups: [...page.groups, {
        id: `group_${id}`, title: text('Entry {{item}}', 'Entrée {{item}}'), repeatFor: id, questionIds: [childId], groups: [],
      }] })
      break
    }
    case 'claim': case 'forecast': question = { ...base, type, config: createFinancialConfig({ agencyId, scope: 'all', cadence: 'monthly', balanceEnforcement: 'mandatory' }) }; break
    default: { const exhaustive: never = type; throw new Error(`Unsupported field kind: ${exhaustive}`) }
  }
  value.questions.push(question)
  value.pages = value.pages.map((page, index) => index ? page : { ...page, questionIds: [...page.questionIds, id] })
  return { definition: orderFields(value), questionId: id, nextQuestionSequence: sequence }
}

export const nestedGroups = (groups: AdvancedGroup[]): AdvancedGroup[] => groups.flatMap(group => [group, ...nestedGroups(group.groups)])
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
    && conditionPredicates(question.visibleWhen).some(predicate => removed.has(predicate.questionId)))
  const structuralReference = definition.pages.some(page => page.branches.some(branch => conditionPredicates(branch.when).some(predicate => removed.has(predicate.questionId))))
    || groups.some(group => conditionPredicates(group.visibleWhen).some(predicate => removed.has(predicate.questionId)))
  if (structuralReference) return { kind: 'referenced', questionIds: [questionId] }
  if (dependents.length) return { kind: 'referenced', questionIds: dependents.map(question => question.id) }
  if (groups.some(group => group.questionIds.includes(questionId) && group.questionIds.length === 1
    && group.repeatFor && !removed.has(group.repeatFor))) return { kind: 'lastField' }
  if (definition.questions.every(question => removed.has(question.id))) return { kind: 'lastField' }
  const value = clone(definition)
  value.questions = value.questions.filter(question => !removed.has(question.id))
  const retainGroups = (items: AdvancedGroup[]): AdvancedGroup[] => items.filter(group => !group.repeatFor || !removed.has(group.repeatFor))
    .map(group => ({ ...group, questionIds: group.questionIds.filter(id => !removed.has(id)), groups: retainGroups(group.groups) }))
  value.pages = value.pages.map(page => ({ ...page, questionIds: page.questionIds.filter(id => !removed.has(id)), groups: retainGroups(page.groups) }))
  if (designerSurveySchema.safeParse(definition).success && !designerSurveySchema.safeParse(value).success)
    return { kind: 'referenced', questionIds: [questionId] }
  return { kind: 'removed', definition: value }
}

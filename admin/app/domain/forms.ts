import { z } from 'zod'
import { extensionFormOpportunityId, extensionFormSection, extensionFormSeeds, financialSourceFor, manualFormSection, rawFormSeeds, seedSavedAt } from '../data/forms'
import { addFormField as addBuilderField, designerSurveySchema, createFormDefinition, questionSequence, validateDefinition as validateBuilderDefinition } from '@gcs-ssc-portal-portail/forms'
import type { DefinitionIssue, FinancialConfig, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
export { createFormDefinition, fieldKinds, maximumFields, moveFormField, nestedGroups, removeFormField } from '@gcs-ssc-portal-portail/forms'
export type { DefinitionIssue, FieldKind } from '@gcs-ssc-portal-portail/forms'

export const maximumForms = 12
export const maximumPublishedRevisions = 50

const formIdSchema = z.string().regex(/^(?:[1-9][0-9]*|form-[a-z0-9-]+)$/).max(64).brand<'FormId'>()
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
const clone = <T>(value: T): T => structuredClone(value)
const issue = (path: (string | number)[], code: DefinitionIssue['code'], message: string): DefinitionIssue => ({ path, code, message })

function freezePublished<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezePublished)
    Object.freeze(value)
  }
  return value
}

export function validateDefinition(input: unknown, agencyId: string | null = '801') {
  return validateBuilderDefinition(input, agencyId === null ? undefined : financialSourceFor(agencyId))
}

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

export function parseFormsState(input: unknown, agencyId = '801'): { kind: 'valid'; state: FormsEnvelope } | { kind: 'invalid' } {
  if (agencyId === '801' && input && typeof input === 'object' && !('sections' in input)) {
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

export function createFormsState(agencyId = '801'): FormsEnvelope {
  const seeds = agencyId === '801' ? rawFormSeeds
    : agencyId === '802' ? extensionFormSeeds
    : []
  const sections = agencyId === '801' ? [manualFormSection] : agencyId === '802' ? [extensionFormSection] : []
  const state = envelopeSchema(agencyId).parse({ version: 1, sections, forms: seeds.map(seed => ({
    ...(seed.id === '1005'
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
export function saveFormDraft({ agencyId = '801', record, definition, nextQuestionSequence, at }: SaveOptions): { kind: 'saved'; record: FormRecord } | { kind: 'invalid'; issues: DefinitionIssue[] } {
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

export function createLocalForm({ forms, at, imported, agencyId = '801', association = { sectionId: manualFormSection.id } }: {
  forms: FormRecord[]; at: string; imported?: SurveyDefinition; agencyId?: string; association?: FormAssociation
}): FormRecord {
  if (forms.length >= maximumForms) throw new RangeError('The local form catalogue is full.')
  let sequence = 1
  const prefix = agencyId === '801' ? 'form-local' : `form-local-${agencyId}`
  while (forms.some(record => record.id === `${prefix}-${sequence}`)) sequence++
  return recordSchema.parse({
    id: `${prefix}-${sequence}`, ...association, financialSourceId: financialSourceFor(agencyId).id, nextQuestionSequence: imported ? Math.max(0, ...questionSequence(imported)) + 1 : 2,
    draft: { sequence: 1, savedAt: at, definition: imported ?? createFormDefinition() }, published: [],
  })
}

export function createFinancialConfig({ scope, cadence, balanceEnforcement, agencyId = '801' }: { agencyId?: string; scope: 'all' | 'staff' | 'supplies'; cadence: 'monthly' | 'quarterly'; balanceEnforcement: 'mandatory' | 'advisory' }): FinancialConfig {
  const financialSource = financialSourceFor(agencyId)
  return {
    currency: financialSource.currency, agreementValue: financialSource.agreementValue,
    alreadyClaimed: financialSource.alreadyClaimed, asOf: financialSource.asOf, periodStart: financialSource.periodStart,
    cadence, balanceEnforcement,
    categories: financialSource.categories.map(category => ({ ...clone(category), subsections: category.subsections.filter(entry => scope === 'all' || entry.id === scope).map(clone) })),
  }
}

export function addFormField({ agencyId, financialConfig, ...input }: Parameters<typeof addBuilderField>[0] & { agencyId?: string }) {
  return addBuilderField({ ...input, financialConfig: financialConfig ?? (
    input.type === 'claim' || input.type === 'forecast'
      ? createFinancialConfig({ agencyId, scope: 'all', cadence: 'monthly', balanceEnforcement: 'mandatory' })
      : undefined
  ) })
}

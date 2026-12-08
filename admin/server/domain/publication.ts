import { z } from 'zod'
import { designerSurveySchema, financialConfigSchema } from '@gcs-ssc-portal-portail/forms'
import { isIntegrationStatusLabel } from '../../../shared/integration-status'
import { id, revision } from './http'

export const subject = z.enum(['agreement', 'claim', 'forecast', 'application'])
export const bilingual = z.strictObject({ en: z.string().trim().min(1).max(255), fr: z.string().trim().min(1).max(255) })
const title = {
  title: bilingual, streamId: id, opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
  program: z.strictObject({ id, title: bilingual }).optional(), streamTitle: bilingual.optional(),
}
const nativeId = z.string().regex(/^[1-9][0-9]{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n)
const integrationStatusLabel = z.string().trim().min(1).refine(isIntegrationStatusLabel)
const nativeApplications = z.array(z.strictObject({
  id: nativeId,
  proponentId: nativeId,
  sharedAt: z.iso.datetime().max(32),
  status: z.strictObject({
    label: z.strictObject({ en: integrationStatusLabel, fr: integrationStatusLabel }),
    colour: z.enum(['neutral', 'blue', 'green', 'amber', 'red']),
    terminal: z.boolean(),
  }).nullable(),
})).max(250).refine(entries => new Set(entries.map(entry => entry.id)).size === entries.length,
  'Native application IDs must be unique')
const financialField = z.strictObject({
  target: z.enum(['claim', 'forecast']), title: bilingual, nativeDefinition: z.json(),
  definition: z.strictObject({
    fieldId: nativeId, kind: z.enum(['text', 'number', 'currency', 'relational', 'email', 'date', 'table', 'repeating']),
    required: z.boolean(), order: z.int().nonnegative(), multiple: z.boolean(),
    presentation: z.enum(['single_line', 'multiline', 'checkboxes']), discriminator: z.boolean(),
    minimum: z.number().nullable(), maximum: z.number().nullable(), decimalPlaces: z.int().min(0).max(324).nullable(),
    section: z.strictObject({ id: nativeId, title: bilingual, order: z.int().nonnegative(), beforeEntity: z.boolean() }).nullable(),
    structure: z.json(),
    options: z.array(z.strictObject({ id: nativeId, title: bilingual,
      category: z.strictObject({ en: z.string().nullable(), fr: z.string().nullable() }),
    })),
  }),
})
export type FinancialField = z.infer<typeof financialField>
const financial = z.strictObject({
  fiscalYearId: nativeId,
  balance: financialConfigSchema,
  lines: z.array(z.strictObject({ categoryId: id, subsectionId: id, lineItemId: id.optional(), budgetLineItemId: nativeId })).max(2000),
}).refine(value => new Set(value.lines.map(line =>
  JSON.stringify([line.categoryId, line.subsectionId, line.lineItemId]))).size === value.lines.length,
'Budget-line mappings must be unique')
const opportunityOption = z.strictObject({ id, title: bilingual })
const opportunityInformation = z.strictObject({
  summary: bilingual.optional(),
  applicants: z.array(opportunityOption).max(50).optional(),
  regions: z.array(opportunityOption).max(50).optional(),
  funder: opportunityOption.optional(),
  maximumCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  objectives: z.array(bilingual).max(50).optional(),
  support: bilingual.optional(),
}).optional()
export const context = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('agreement'), ...title, agreementNumber: z.string().trim().min(1).max(128).optional(), proponentIds: z.array(id).min(1).max(250),
    financial: z.array(financial).max(12).default([]), financialFields: z.array(financialField).optional() }),
  z.strictObject({ kind: z.literal('opportunity'), ...title, proponentIds: z.array(id).max(250), nativeApplications: nativeApplications.optional(), information: opportunityInformation }),
]).refine(value => Date.parse(value.opensAt) < Date.parse(value.closesAt), 'Opening must precede closing')
  .refine(value => value.kind !== 'agreement' || new Set(value.financial.map(year => year.balance.periodStart)).size === value.financial.length,
    'Fiscal periods must be unique')

export const formPin = z.strictObject({ formId: id, revision })
export const link = z.strictObject({
  id, revision, contextId: id, organizationId: id, proponentId: id, connectionId: id.nullable(), active: z.boolean(),
})
export const category = z.strictObject({ id, title: bilingual })
export const otherForm = z.strictObject({ maxRuns: revision.nullable(), category: category.optional() })
export const bundle = z.strictObject({ subject, forms: z.array(formPin.extend({ definition: designerSurveySchema, streamFields: z.array(financialField).optional(), otherForm: otherForm.optional() })).min(1) })
export const publication = z.strictObject({
  formatVersion: z.literal(1), agencyId: id, publicationId: id, contextRevision: revision,
  link, context, bundles: z.array(bundle).max(3),
}).refine(({ link, context }) => context.kind !== 'opportunity' || context.nativeApplications === undefined
  || (link.active && link.connectionId !== null
    && context.nativeApplications.every(entry => entry.proponentId === link.proponentId)),
'Native applications must match the active publication link')

export type Subject = z.infer<typeof subject>
export type Context = z.infer<typeof context>
export type Publication = z.infer<typeof publication>

export function contextForPublication(source: Context, mapping: Publication['link']): Context {
  if (source.kind === 'agreement') {
    const { financialFields: _financialFields, ...context } = source
    return context
  }
  const { nativeApplications, ...context } = source
  if (!mapping.active || mapping.connectionId === null || !nativeApplications) return context
  return { ...context, nativeApplications: nativeApplications.filter(entry => entry.proponentId === mapping.proponentId) }
}

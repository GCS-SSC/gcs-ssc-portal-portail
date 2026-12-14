import { z } from 'zod'
import { designerSurveySchema, financialConfigSchema } from '@gcs-ssc-portal-portail/forms'
import { id, revision } from './http'

export const subject = z.enum(['agreement', 'claim', 'forecast', 'application'])
export const bilingual = z.strictObject({ en: z.string().trim().min(1).max(255), fr: z.string().trim().min(1).max(255) })
const title = {
  title: bilingual, streamId: id, opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
  program: z.strictObject({ id, title: bilingual }).optional(), streamTitle: bilingual.optional(),
}
const budgetId = z.string().regex(/^[1-9][0-9]{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n)
const financial = z.strictObject({
  fiscalYearId: budgetId,
  balance: financialConfigSchema,
  lines: z.array(z.strictObject({ categoryId: id, subsectionId: id, lineItemId: id.optional(), budgetLineItemId: budgetId })).max(2000),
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
const opportunity = z.strictObject({
  kind: z.literal('opportunity'), title: bilingual, opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
  proponentIds: z.array(id).max(250), information: opportunityInformation,
  streams: z.array(opportunityOption).min(1).refine(items => new Set(items.map(item => item.id)).size === items.length),
})
export const context = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('agreement'), ...title, agreementNumber: z.string().trim().min(1).max(128).optional(), proponentIds: z.array(id).min(1).max(250),
    financial: z.array(financial).max(12).default([]) }),
  opportunity,
]).refine(value => Date.parse(value.opensAt) < Date.parse(value.closesAt), 'Opening must precede closing')
  .refine(value => value.kind !== 'agreement' || new Set(value.financial.map(year => year.balance.periodStart)).size === value.financial.length,
    'Fiscal periods must be unique')

export const formPin = z.strictObject({ formId: id, revision })
export const link = z.strictObject({
  id, revision, contextId: id, organizationId: id, proponentId: id, active: z.boolean(),
})
export const category = z.strictObject({ id, title: bilingual })
export const otherForm = z.strictObject({ maxRuns: revision.nullable(), category: category.optional() })
export const bundle = z.strictObject({ subject, forms: z.array(formPin.extend({ definition: designerSurveySchema, otherForm: otherForm.optional() })).min(1) })
export const publication = z.strictObject({
  formatVersion: z.literal(1), agencyId: id, publicationId: id, contextRevision: revision,
  link, context, bundles: z.array(bundle).max(3),
})

export type Subject = z.infer<typeof subject>
export type Context = z.infer<typeof context>
export type Publication = z.infer<typeof publication>

export function runLimitReached(maxRuns: number | null | undefined, acceptedRuns: number) {
  return maxRuns !== null && maxRuns !== undefined && acceptedRuns >= maxRuns
}

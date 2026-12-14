import { z } from 'zod'
import { workingQuestionnaire } from './applicationBuilder'
import { productionId, productionRevision } from './production'

const sequence = z.number().int().min(0).max(2147483647)
const pin = z.strictObject({ formId: productionId, revision: productionRevision })
const editable = {
  forms: z.array(pin).max(12).refine(forms => new Set(forms.map(form => form.formId)).size === forms.length),
  acknowledged: z.boolean(),
  workingDefinition: workingQuestionnaire.optional(),
}

export const applicationSetup = z.strictObject({
  ...editable,
  revision: sequence,
  published: z.boolean(),
  eligibility: z.strictObject({ en: z.string(), fr: z.string() }).optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
  updatedByName: z.string().optional(),
  updatedBy: z.string().optional(),
  publishedAt: z.iso.datetime().optional(),
  publishedByName: z.string().optional(),
  publishedBy: z.string().optional(),
  acknowledgedAt: z.iso.datetime().optional(),
  acknowledgedBy: z.string().optional(),
  acknowledgedVersion: productionRevision.optional(),
})

export const applicationSetupCommand = z.strictObject({
  ...editable,
  action: z.enum(['save', 'publish', 'unpublish']),
  expectedRevision: sequence,
  contextRevision: productionRevision,
  organizationId: productionId.optional(),
  publicationId: productionId.optional(),
}).refine(input => input.organizationId === undefined && input.publicationId === undefined
  || input.action === 'unpublish' && input.organizationId !== undefined && input.publicationId !== undefined)

export type ApplicationSetup = z.infer<typeof applicationSetup>
export type ApplicationSetupCommand = z.infer<typeof applicationSetupCommand>

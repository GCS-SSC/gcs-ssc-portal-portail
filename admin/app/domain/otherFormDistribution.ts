import { readRouteId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { agreementNumber, bilingualName, productionId, productionRevision } from './production'

export const distributionAudience = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('all') }),
  z.strictObject({ kind: z.literal('program'), id: productionId }),
  z.strictObject({ kind: z.literal('stream'), id: productionId }),
  z.strictObject({ kind: z.literal('agreements'), numbers: z.array(agreementNumber).min(1).max(1000) }),
  z.strictObject({ kind: z.literal('records'), contextIds: z.array(productionId).min(1).max(1000) }),
])
export type DistributionAudience = z.infer<typeof distributionAudience>
export const distributionSelection = z.strictObject({
  form: z.strictObject({ formId: productionId, revision: productionRevision }),
  categoryId: productionId.optional(),
  maxRuns: productionRevision.nullable(),
  audience: distributionAudience,
})
export const distributionRecipient = z.object({
  recordId: productionId,
  title: bilingualName,
  number: agreementNumber.nullable(),
  organizationId: productionId,
  organizationName: z.string().min(1),
})
export const distributionReview = z.object({
  reviewToken: z.string().regex(/^[a-f0-9]{64}$/),
  recipients: z.array(distributionRecipient).min(1),
})
export const distributionCommand = distributionSelection.extend({
  reviewToken: distributionReview.shape.reviewToken, commandId: productionId,
})

export function parseAudience(kind: DistributionAudience['kind'], value: string) {
  const entries = [...new Set(value.split(/[\r\n]+/).map(item => item.trim()).filter(Boolean))].sort()
  const input = kind === 'all' ? { kind }
    : kind === 'agreements' ? { kind, numbers: entries }
    : kind === 'records' ? { kind, contextIds: entries.map(reference => readRouteId('record', reference)) }
    : { kind, id: value }
  return distributionAudience.safeParse(input).data
}

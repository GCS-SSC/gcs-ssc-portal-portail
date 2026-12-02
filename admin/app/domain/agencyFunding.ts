import { z } from 'zod'

export const catalogueKinds = ['program', 'stream', 'agreement', 'opportunity'] as const
const fundingKind = z.enum([...catalogueKinds, 'budget', 'category', 'subsection', 'lineItem', 'streamCategory', 'streamLineItem', 'outcome', 'activity'])
export type FundingKind = z.infer<typeof fundingKind>

export const childKinds: Record<FundingKind, readonly FundingKind[]> = {
  program: ['stream'],
  stream: ['streamCategory', 'outcome', 'agreement', 'opportunity'],
  opportunity: [],
  agreement: ['budget', 'category', 'activity'],
  budget: ['category'],
  category: ['subsection', 'lineItem'],
  subsection: ['lineItem'],
  lineItem: [],
  streamCategory: ['streamLineItem'],
  streamLineItem: [],
  outcome: [],
  activity: [],
}

const title = z.string().trim().min(1).max(120)
export const fundingFields = z.strictObject({
  title: z.strictObject({ en: title, fr: title }),
  description: z.strictObject({ en: z.string().trim().min(1).max(2000), fr: z.string().trim().min(1).max(2000) }).optional(),
  outcomeId: z.string().min(1).optional(),
  amountCents: z.number().int().min(0).max(999_999_999).nullable(),
})

const record = fundingFields.extend({
  id: z.string().min(1),
  kind: fundingKind,
  parentId: z.string().nullable(),
})
export type FundingRecord = z.infer<typeof record>
export type FundingCatalogueRecord<Kind extends 'opportunity' | 'stream'> = Readonly<Omit<FundingRecord, 'kind' | 'title'> & {
  kind: Kind
  title: Readonly<FundingRecord['title']>
}>

export const fundingStorageSchema = z.strictObject({
  version: z.literal(1),
  agencies: z.record(z.string().min(1), z.array(record).refine(records => {
    const byId = new Map(records.map(item => [item.id, item]))
    return byId.size === records.length && records.every(item => {
      if ((item.kind === 'lineItem') !== (item.amountCents !== null)) return false
      if (item.kind === 'activity') {
        const agreement = byId.get(item.parentId ?? '')
        const outcome = byId.get(item.outcomeId ?? '')
        if (agreement?.kind !== 'agreement' || outcome?.kind !== 'outcome' || agreement.parentId !== outcome.parentId) return false
      } else if (item.outcomeId !== undefined) return false
      return item.parentId === null
        ? item.kind === 'program'
        : childKinds[byId.get(item.parentId)?.kind ?? 'lineItem'].includes(item.kind)
    })
  })),
})

export type AgencyFundingState = z.infer<typeof fundingStorageSchema>

export function parseFundingAmount(value: string): number | null {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}

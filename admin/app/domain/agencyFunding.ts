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

export type SaveFunding = Pick<FundingRecord, 'kind' | 'parentId'> & {
  agencyId: string
  id: string | null
  fields: Pick<FundingRecord, 'title' | 'amountCents' | 'description' | 'outcomeId'>
}

function validFundingTree(records: FundingRecord[]) {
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
}

const catalogueId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
const productionFundingRecords = z.array(record.extend({
  id: catalogueId, parentId: catalogueId.nullable(), outcomeId: catalogueId.optional(),
})).refine(validFundingTree, 'Funding records must have unique IDs and valid parents, outcomes and amounts')
  .refine(records => records.every(item => (item.kind === 'program') === (item.description !== undefined)),
    'Programs must have bilingual descriptions')

const catalogueRevision = z.number().int().nonnegative().max(2147483647)
export const fundingCatalogue = z.strictObject({ revision: catalogueRevision, records: productionFundingRecords })
export const fundingCatalogueBrowse = fundingCatalogue.extend({ configuredContextIds: z.array(catalogueId) })
export const fundingCatalogueWrite = fundingCatalogue.omit({ revision: true }).extend({ expectedRevision: catalogueRevision })
export type FundingCatalogueSnapshot = z.infer<typeof fundingCatalogue>

export const fundingStorageSchema = z.strictObject({
  version: z.literal(1),
  agencies: z.record(z.string().min(1), z.array(record).refine(validFundingTree)),
})

export type AgencyFundingState = z.infer<typeof fundingStorageSchema>

export function parseFundingAmount(value: string): number | null {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}

export function fundingCatalogueView(snapshot: FundingCatalogueSnapshot, recordId: string | undefined): FundingCatalogueSnapshot {
  if (recordId === undefined) return { ...snapshot, records: snapshot.records.filter(item => item.kind === 'program') }
  const byId = new Map(snapshot.records.map(item => [item.id, item]))
  const current = byId.get(recordId)
  if (!current) return { ...snapshot, records: [] }
  const visible = new Set([current.id])
  let agreement = current.kind === 'agreement' ? current : undefined
  let ancestor = current.parentId ? byId.get(current.parentId) : undefined
  while (ancestor) {
    visible.add(ancestor.id)
    if (ancestor.kind === 'agreement') agreement = ancestor
    ancestor = ancestor.parentId ? byId.get(ancestor.parentId) : undefined
  }
  for (const item of snapshot.records) {
    if (item.parentId === current.id ||
        (agreement?.kind === 'agreement' && item.kind === 'outcome' && item.parentId === agreement.parentId)) {
      visible.add(item.id)
    }
  }
  return { ...snapshot, records: snapshot.records.filter(item => visible.has(item.id)) }
}

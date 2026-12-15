import { opportunityOptionKey } from '../../../shared/opportunitySetup'
import { z } from 'zod'
import { agencyFiscalYears, fiscalYearNumber } from './agencyFiscalYears'
import type { AgencyFiscalYear } from './agencyFiscalYears'

export const catalogueKinds = ['program', 'stream', 'agreement'] as const
const fundingKind = z.enum([...catalogueKinds, 'budget', 'category', 'subsection', 'lineItem', 'streamCategory', 'streamLineItem', 'outcome', 'activity'])
export type FundingKind = z.infer<typeof fundingKind>

export const childKinds: Record<FundingKind, readonly FundingKind[]> = {
  program: ['stream'],
  stream: ['streamCategory', 'outcome', 'agreement'],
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
  fiscalYear: fiscalYearNumber.optional(),
  streamCategoryId: z.string().min(1).optional(),
  amountCents: z.number().int().min(0).max(999_999_999).nullable(),
})

const opportunityInstant = z.iso.datetime().refine(value => !/\.\d{7}/.test(value)).transform(value =>
  value.replace(/\.([0-9]+)Z$/, (_, fraction: string) => {
    const digits = fraction.replace(/0+$/, '')
    return digits ? '.' + digits + 'Z' : 'Z'
  }))

export const opportunityWindow = z.strictObject({
  opensAt: opportunityInstant, closesAt: opportunityInstant,
}).refine(value => Date.parse(value.opensAt) < Date.parse(value.closesAt))

type OpportunityTitle = z.infer<typeof fundingFields.shape.title>

export { opportunityOptionKey }

export async function opportunityOption(value: OpportunityTitle) {
  const label = fundingFields.shape.title.parse(value)
  const bytes = new TextEncoder().encode(opportunityOptionKey(label))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  const id = Array.from(new Uint8Array(hash, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
  return { id, title: label }
}

const record = fundingFields.extend({
  id: z.string().min(1),
  kind: fundingKind,
  parentId: z.string().nullable(),
})
export type FundingRecord = z.infer<typeof record>
export type SaveFunding = Pick<FundingRecord, 'kind' | 'parentId'> & {
  agencyId: string
  budgetCategory?: { budgetId: string; streamCategoryId: string }
  fiscalYear?: AgencyFiscalYear
  id: string | null
  fields: Pick<FundingRecord, 'title' | 'amountCents' | 'description' | 'outcomeId'>
}

export function isAgreementOutcome(agreement: Readonly<FundingRecord> | undefined, outcome: Readonly<FundingRecord> | undefined) {
  return agreement?.kind === 'agreement' && outcome?.kind === 'outcome' && agreement.parentId === outcome.parentId
}

function validFundingTree(records: FundingRecord[]) {
  const byId = new Map(records.map(item => [item.id, item]))
  const budgetYears = new Set<string>()
  const linkedCategories = new Set<string>()
  return byId.size === records.length && records.every(item => {
    if (item.streamCategoryId !== undefined) {
      const budget = byId.get(item.parentId ?? '')
      const agreement = byId.get(budget?.parentId ?? '')
      const source = byId.get(item.streamCategoryId)
      const key = JSON.stringify([item.parentId, item.streamCategoryId])
      if (item.kind !== 'category' || budget?.kind !== 'budget' || agreement?.kind !== 'agreement'
        || source?.kind !== 'streamCategory' || source.parentId !== agreement.parentId || linkedCategories.has(key)) return false
      linkedCategories.add(key)
    }
    if (item.fiscalYear !== undefined) {
      if (item.kind !== 'budget') return false
      const key = JSON.stringify([item.parentId, item.fiscalYear])
      if (budgetYears.has(key)) return false
      budgetYears.add(key)
    }
    if ((item.kind === 'lineItem') !== (item.amountCents !== null)) return false
    if (item.kind === 'activity') {
      const agreement = byId.get(item.parentId ?? '')
      const outcome = byId.get(item.outcomeId ?? '')
      if (!isAgreementOutcome(agreement, outcome)) return false
    } else if (item.outcomeId !== undefined) return false
    return item.parentId === null
      ? item.kind === 'program'
      : childKinds[byId.get(item.parentId)?.kind ?? 'lineItem'].includes(item.kind)
  })
}

const catalogueId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
const productionFundingRecords = z.array(record.extend({
  id: catalogueId, parentId: catalogueId.nullable(), outcomeId: catalogueId.optional(), streamCategoryId: catalogueId.optional(),
})).refine(validFundingTree, 'Funding records must have unique IDs and valid parents, outcomes and amounts')
  .refine(records => records.every(item => (item.kind === 'program') === (item.description !== undefined)),
    'Programs must have bilingual descriptions')

const catalogueRevision = z.number().int().nonnegative().max(2147483647)
export const fundingCatalogue = z.strictObject({ revision: catalogueRevision, records: productionFundingRecords })
const catalogueView = fundingCatalogue.extend({ budgetedCategoryIds: z.array(catalogueId) })
export type FundingCatalogueView = z.infer<typeof catalogueView>
export const fundingCatalogueBrowse = catalogueView.extend({ configuredContextIds: z.array(catalogueId) })
export const fundingCatalogueWrite = fundingCatalogue.omit({ revision: true }).extend({
  expectedRevision: catalogueRevision,
  expectedFiscalYears: agencyFiscalYears.min(1).refine(years => new Set(years.map(item => item.year)).size === years.length).optional(),
})
export type FundingCatalogueSnapshot = z.infer<typeof fundingCatalogue>

export function parseFundingAmount(value: string): number | null {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}

export function hasFundingPage(kind: string | undefined) {
  return kind === 'program' || kind === 'stream' || kind === 'agreement'
}

export function fundingCatalogueView(snapshot: FundingCatalogueSnapshot, recordId: string | undefined): FundingCatalogueView {
  if (recordId === undefined) return { ...snapshot, budgetedCategoryIds: [], records: snapshot.records.filter(item => item.kind === 'program') }
  const byId = new Map(snapshot.records.map(item => [item.id, item]))
  const current = byId.get(recordId)
  if (!current || !hasFundingPage(current.kind)) {
    return { ...snapshot, budgetedCategoryIds: [], records: [] }
  }
  const visible = new Set([current.id])
  let ancestor = current.parentId ? byId.get(current.parentId) : undefined
  while (ancestor) {
    visible.add(ancestor.id)
    ancestor = ancestor.parentId ? byId.get(ancestor.parentId) : undefined
  }
  for (const item of snapshot.records) {
    if (item.parentId === current.id ||
        (current.kind === 'agreement' && (item.kind === 'outcome' || item.kind === 'streamCategory') && item.parentId === current.parentId)) {
      visible.add(item.id)
    }
  }
  const budgetedCategoryIds = new Set<string>()
  if (current.kind === 'stream') {
    for (const item of snapshot.records) {
      if (item.kind === 'streamLineItem' && item.parentId && visible.has(item.parentId)) visible.add(item.id)
      if (item.streamCategoryId && visible.has(item.streamCategoryId)) budgetedCategoryIds.add(item.streamCategoryId)
    }
  }
  if (current.kind === 'agreement') {
    const budgetIds = new Set(snapshot.records.filter(item => item.kind === 'budget' && item.parentId === current.id).map(item => item.id))
    const categoryIds = new Set(snapshot.records.filter(item => item.kind === 'category' && item.parentId && budgetIds.has(item.parentId)).map(item => item.id))
    const subsectionIds = new Set(snapshot.records.filter(item => item.kind === 'subsection' && item.parentId && categoryIds.has(item.parentId)).map(item => item.id))
    for (const item of snapshot.records) {
      if (categoryIds.has(item.id) || subsectionIds.has(item.id) ||
          (item.kind === 'lineItem' && item.parentId && (categoryIds.has(item.parentId) || subsectionIds.has(item.parentId)))) {
        visible.add(item.id)
      }
    }
  }
  return { ...snapshot, budgetedCategoryIds: [...budgetedCategoryIds], records: snapshot.records.filter(item => visible.has(item.id)) }
}

import type { z } from 'zod'
import type { sharedOpportunity, sharedOpportunityWrite } from './production'

type Opportunity = z.infer<typeof sharedOpportunity>
type Summary = Pick<z.infer<typeof sharedOpportunityWrite>, 'title' | 'businessReference' | 'supportEmail' | 'streamIds'>
type SummaryDraft = Summary['title'] & Omit<Summary, 'title'>

export function summaryDirty(draft: SummaryDraft, original: SummaryDraft | undefined) {
  if (!original) return false
  const selected = new Set(draft.streamIds)
  return draft.en !== original.en || draft.fr !== original.fr
    || draft.businessReference !== original.businessReference || draft.supportEmail !== original.supportEmail
    || draft.streamIds.length !== original.streamIds.length || original.streamIds.some(id => !selected.has(id))
}

export function listingInformationWrite({ funder, ...details }: NonNullable<Opportunity['context']['information']>) {
  return { ...details, ...(funder && { funderId: funder.id }) }
}

export function opportunitySummaryWrite(id: string, summary: Summary, selected?: Opportunity) {
  const context = selected?.context
  return {
    ...summary, id: selected?.id ?? id, expectedRevision: selected?.revision ?? 0,
    information: context?.information && listingInformationWrite(context.information),
    window: context?.opensAt && context.closesAt ? { opensAt: context.opensAt, closesAt: context.closesAt } : undefined,
  } satisfies z.infer<typeof sharedOpportunityWrite>
}

export function referenceUsed(items: Opportunity[], reference: string, id?: string) {
  const key = reference.trim().toLowerCase()
  return items.some(item => item.id !== id && item.context.businessReference.trim().toLowerCase() === key)
}

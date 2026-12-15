import { currentPublications } from './production'
import type { ContextRevision, FormRevision, PublicationEntry } from './production'

export const financialSubjects = ['claim', 'forecast'] as const
export type FinancialSubject = typeof financialSubjects[number]
export type AgreementSubject = 'agreement' | FinancialSubject
type Pins = Record<AgreementSubject, (FormRevision & { beforeAmounts?: boolean })[]>
type Years = Record<FinancialSubject, string | null>

export function agreementLibrary(forms: FormRevision[]) {
  const questionnaires: FormRevision[] = []
  const editOnly: FormRevision[] = []
  for (const form of forms) {
    if (form.definition.questions.some(question => question.type === 'claim' || question.type === 'forecast')) editOnly.push(form)
    else questionnaires.push(form)
  }
  return { questionnaires, editOnly }
}

export function agreementDraft(record: ContextRevision, organizationId: string, publications: PublicationEntry[]) {
  const head = currentPublications(publications, record.contextId).find(entry => entry.payload.organizationId === organizationId)
  const bundles = head?.payload.bundles
  const agreement = bundles?.find(bundle => bundle.subject === 'agreement')?.forms ?? []
  const distributed = agreement.filter(form => form.otherForm)
  const pins: Pins = { agreement: agreement.filter(form => !form.otherForm), claim: [], forecast: [] }
  const years: Years = { claim: '', forecast: '' }
  const issuedBudgets: Partial<Record<FinancialSubject, { period?: string; fiscalYearId?: string }>> = {}
  let forecastCadence: 'monthly' | 'quarterly' = 'monthly'
  const configured = record.context.kind === 'agreement' ? record.context.financial : []
  for (const subject of financialSubjects) {
    const forms = bundles?.find(bundle => bundle.subject === subject)?.forms
    if (!forms) continue
    const amounts = forms.findIndex(form => form.formId === 'agreement-' + subject)
    const question = forms[amounts]?.definition.questions.find(item => item.type === subject)
    const config = question?.type === 'claim' || question?.type === 'forecast' ? question.config : undefined
    const issued = head?.payload.context.financial?.find(year => year.balance.periodStart === config?.periodStart
      && year.balance.currency === config.currency)
    const match = configured.find(year => year.fiscalYearId === issued?.fiscalYearId
      && year.balance.periodStart === issued.balance.periodStart && year.balance.currency === issued.balance.currency)
    years[subject] = match?.fiscalYearId ?? null
    issuedBudgets[subject] = { period: config?.periodStart, fiscalYearId: issued?.fiscalYearId }
    pins[subject] = forms.flatMap((form, index) => index === amounts ? [] : [{ ...form, beforeAmounts: index < amounts }])
    if (subject === 'forecast' && config?.cadence) forecastCadence = config.cadence
  }
  return { expectedHead: head?.publicationId ?? null, pins, distributed, years, issuedBudgets, forecastCadence }
}

export function removedSelections(reviewed: ReturnType<typeof agreementDraft>, pins: Pins, years: Years) {
  const removed: { subject: AgreementSubject; form?: FormRevision; period?: string; fiscalYearId?: string }[] = []
  for (const subject of ['agreement', ...financialSubjects] as const) {
    const disabled = subject !== 'agreement' && years[subject] === ''
    if (subject !== 'agreement' && reviewed.years[subject] !== '' && years[subject] !== reviewed.years[subject])
      removed.push({ subject, ...reviewed.issuedBudgets[subject] })
    for (const form of reviewed.pins[subject]) {
      if (disabled || !pins[subject].some(pin => pin.formId === form.formId && pin.revision === form.revision))
        removed.push({ subject, form })
    }
  }
  return removed
}

import { subjectGrantRole } from './applicant-organization'
import { readApiError } from '@gcs-ssc-portal-portail/api-errors'
import { z } from 'zod'
import type { InjectionKey, ShallowRef } from 'vue'
import { answersSchema, financialConfigSchema, surveyV6Schema } from '@gcs-ssc-portal-portail/forms'
import type { SurveyAnswers } from '@gcs-ssc-portal-portail/forms'

export const allocatedDraftId = z.object({ id: z.string().regex(/^[1-9][0-9]*$/) })

export const subjectSchema = z.enum(['agreement', 'claim', 'forecast', 'application'])
export type ApplicantSubject = z.infer<typeof subjectSchema>

export function submissionRecordKind(subject?: ApplicantSubject) {
  return subject === 'claim' || subject === 'forecast' ? subject : 'submission'
}

const id = z.string().min(1)
const revision = z.number().int().positive()
const label = z.object({ en: z.string(), fr: z.string() })
const opportunityOption = z.object({ id, title: label })
const context = z.object({
  kind: z.enum(['agreement', 'opportunity']),
  title: label,
  agreementNumber: z.string().optional(),
  program: z.object({ id, title: label }).optional(),
  streamId: id.optional(),
  streamTitle: label.optional(),
  financial: z.array(z.object({ fiscalYearId: id, balance: financialConfigSchema })).optional(),
  information: z.object({
    summary: label.optional(),
    applicants: z.array(opportunityOption).optional(),
    regions: z.array(opportunityOption).optional(),
    funder: opportunityOption.optional(),
    maximumCents: z.number().int().nonnegative().optional(),
    objectives: z.array(label).optional(),
    support: label.optional(),
  }).optional(),
  opensAt: z.iso.datetime(),
  closesAt: z.iso.datetime(),
})
const formCategory = z.object({ id, title: label })
const form = z.object({ formId: id, revision, definition: surveyV6Schema, otherForm: z.object({
  maxRuns: revision.max(2147483647).nullable(), category: formCategory.optional(),
}).optional() })
const bundle = z.object({ subject: subjectSchema, forms: z.array(form) })
  .refine(value => value.subject === 'agreement' || value.forms.length > 0)
const businessStatus = z.object({
  label,
  colour: z.enum(['neutral', 'blue', 'green', 'amber', 'red']),
  terminal: z.boolean(),
})
export const publicationSchema = z.object({
  publicationId: id,
  agencyId: id,
  link: z.object({ contextId: id, organizationId: id }),
  context,
  bundles: z.array(bundle),
  atCapacity: z.boolean().optional(),
  subjectRole: subjectGrantRole.optional(),
  hasSharedApplications: z.boolean().optional(),
  nativeApplications: z.array(z.object({ id, sharedAt: z.iso.datetime(), status: businessStatus.nullable() })).optional(),
  otherFormCategories: z.array(formCategory).optional(),
})
export type ApplicantPublication = z.infer<typeof publicationSchema>
export const agreementParentBreadcrumb: InjectionKey<ShallowRef<ApplicantPublication | undefined>> = Symbol('Agreement parent breadcrumb')
export const publicationsSchema = z.array(publicationSchema)
export type ApplicantBundle = z.infer<typeof bundle>

const formAnswer = z.object({ formId: id, answers: answersSchema })
const lifecycle = {
  status: businessStatus.nullable(), terminal: z.boolean(), requestsPending: z.boolean(),
}
export const submissionStateLabels = {
  draft: { en: 'Draft', fr: 'Brouillon' }, submitted: { en: 'Submitted', fr: 'Soumis' },
  withdrawn: { en: 'Withdrawn', fr: 'Retiré' }, cancelled: { en: 'Cancelled', fr: 'Annulé' },
}
const activityRecord = z.object({
  id, agencyId: id, contextId: id, subject: subjectSchema,
  formId: id.nullable(), title: label, formTitle: label.nullable(),
})
export const activitySchema = z.array(z.discriminatedUnion('state', [
  activityRecord.extend({ state: z.literal('draft'), submittedAt: z.null() }),
  activityRecord.extend({ state: z.enum(['submitted', 'withdrawn', 'cancelled']), submittedAt: z.iso.datetime() }),
]))
export type ApplicantActivity = z.infer<typeof activitySchema>[number]

export function activityPath(item: ApplicantActivity) {
  const id = encodeURIComponent(item.contextId)
  switch (item.subject) {
    case 'application': return `/funding/${id}/apply`
    case 'claim': return `/agreements/${id}/claims`
    case 'forecast': return `/agreements/${id}/forecasts`
    case 'agreement': return item.formId ? `/agreements/${id}/forms/${encodeURIComponent(item.formId)}` : undefined
  }
}
export const draftSummariesSchema = z.array(z.object({
  id, revision, financial: z.object({
    fiscalStart: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/), version: revision, savedAt: z.iso.datetime().nullable(),
    reporting: z.object({ start: z.number().int().min(0).max(11), end: z.number().int().min(0).max(11) }).optional(),
  }).optional(),
}))
export type DraftSummary = z.infer<typeof draftSummariesSchema>[number]

export const draftSchema = z.object({
  ...lifecycle, submissionState: z.enum(['draft', 'submitted', 'cancelled']),
  id, revision, publicationId: id,
  forms: z.array(formAnswer), bundle: bundle.optional(),
  reviewToken: z.string().nullable(),
  submissionId: id.nullable(),
})
export const reviewSchema = z.object({
  reviewToken: z.string(),
  advisories: z.array(z.object({
    formId: id,
    answerId: id,
    issues: z.array(z.object({ path: z.string(), code: z.string() })),
  })),
})
export const receiptSchema = z.object({
  ...lifecycle, submissionState: z.enum(['submitted', 'withdrawn', 'cancelled']),
  submissionId: id, revision, context, publicationId: id, submittedAt: z.iso.datetime(),
  statusBadge: businessStatus.optional(),
  nativeId: z.string().regex(/^[1-9][0-9]{0,18}$/).nullable().optional(),
  items: z.array(formAnswer.extend({
    formRevision: revision, definition: surveyV6Schema,
  })),
})
export const receiptsSchema = z.array(receiptSchema)
export function answersByForm(forms: readonly z.infer<typeof formAnswer>[]): Record<string, SurveyAnswers> {
  return Object.fromEntries(forms.map(({ formId, answers }) => [formId, answers]))
}

export function catalogueApi(organizationId: string, kind: 'agreement' | 'opportunity') {
  const collection = kind === 'agreement' ? 'agreements' : 'opportunities'
  return `/v1/business/organizations/${encodeURIComponent(organizationId)}/${collection}`
}

export type ApplicantTarget = {
  organizationId: string
  contextId: string
  agencyId?: string
  formId?: string
  subject: ApplicantSubject
}

function subjectApi({ organizationId, contextId, subject }: ApplicantTarget) {
  const path = encodeURIComponent(contextId)
  return subject === 'application'
    ? `${catalogueApi(organizationId, 'opportunity')}/${path}`
    : `${catalogueApi(organizationId, 'agreement')}/${path}/subjects/${subject}`
}

export function applicantEndpoint(target: ApplicantTarget, suffix: string, query: Record<string, string> = {}) {
  const parameters = new URLSearchParams(query)
  if (target.formId) parameters.set('formId', target.formId)
  if (target.agencyId) parameters.set('agencyId', target.agencyId)
  const search = parameters.toString()
  return `${subjectApi(target)}/${suffix}${search ? `?${search}` : ''}`
}

export function applicantSubmissionEndpoint(target: ApplicantTarget, draftId: string) {
  const parameters = new URLSearchParams({ contextId: target.contextId, subject: target.subject })
  if (target.formId) parameters.set('formId', target.formId)
  if (target.agencyId) parameters.set('agencyId', target.agencyId)
  return `/v1/business/organizations/${encodeURIComponent(target.organizationId)}/submissions/${encodeURIComponent(draftId)}?${parameters}`
}

export function applicantStatus(error: unknown) {
  return readApiError(error).status
}

export function recordPath(publication: ApplicantPublication) {
  const collection = publication.context.kind === 'agreement' ? '/agreements' : '/funding'
  return `${collection}/${encodeURIComponent(publication.link.contextId)}`
}

export function bundlePath(publication: ApplicantPublication, bundle: ApplicantBundle) {
  const root = recordPath(publication)
  switch (bundle.subject) {
    case 'agreement': return root
    case 'claim': return `${root}/claims`
    case 'forecast': return `${root}/forecasts`
    case 'application': return `${root}/apply`
  }
}

export function agreementFormPath(publication: ApplicantPublication, formId: string) {
  return `${recordPath(publication)}/forms/${encodeURIComponent(formId)}`
}

export function agreementCategoryPath(publication: ApplicantPublication, categoryId: string) {
  return `${recordPath(publication)}/form-categories/${encodeURIComponent(categoryId)}`
}

export function useApplicantSubjectLabels() {
  const { t } = usePortalLocale()
  return (subject: ApplicantSubject) => {
    switch (subject) {
      case 'agreement': return t('Agreement forms', 'Formulaires de l’entente')
      case 'claim': return t('Claims', 'Demandes de remboursement')
      case 'forecast': return t('Forecasts', 'Prévisions')
      case 'application': return t('Funding application', 'Demande de financement')
    }
  }
}

const returnId = { returnId: id }
const questionId = { threadId: id, requestId: id }
const message = z.string()
const reviewerName = z.string().trim().min(1).max(200).optional()
const followUpPayload = z.discriminatedUnion('action', [
  z.object({ action: z.literal('record-linked') }),
  z.object({ action: z.literal('status-changed'), status: businessStatus }),
  z.object({ action: z.literal('return-offered'), ...returnId, message, reviewerName }),
  z.object({ action: z.literal('return-withdrawn'), ...returnId }),
  z.object({ action: z.literal('return-confirmed'), ...returnId }),
  z.object({ action: z.literal('return-pickup'), ...returnId }),
  z.object({ action: z.literal('information-requested'), ...questionId, message, reviewerName }),
  z.object({ action: z.literal('information-closed'), ...questionId }),
  z.object({ action: z.literal('information-reply'), ...questionId, message }),
])
export const followUpsSchema = z.object({
  revision, sequence: z.number().int().nonnegative(), linkId: id, linkRevision: revision,
  nativeId: id.nullable(), nativeSubmissionId: id.nullable(),
  canRespond: z.boolean(),
  entries: z.array(z.object({ revision, sequence: revision, payload: followUpPayload, createdAt: z.iso.datetime() })),
})
export type ApplicantFollowUpAction = Extract<z.infer<typeof followUpPayload>, { action: 'return-pickup' | 'information-reply' }>
export type ApplicantReceipt = z.infer<typeof receiptSchema>

export const agreementFollowUpsSchema = z.array(z.object({
  kind: z.enum(['communications', 'revisions']), submissionId: id, subject: z.enum(['claim', 'forecast']),
  revision, followUpId: id, date: z.iso.datetime(), message,
  status: z.enum(['pending', 'resolved', 'offered', 'confirmed', 'pickup']),
}))

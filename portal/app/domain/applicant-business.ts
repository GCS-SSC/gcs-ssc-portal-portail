import { z } from 'zod'
import { answersSchema, surveyV6Schema } from '@gcs-ssc-portal-portail/forms'
import type { SurveyAnswers } from '@gcs-ssc-portal-portail/forms'

export const subjectSchema = z.enum(['agreement', 'claim', 'forecast', 'application'])
export type ApplicantSubject = z.infer<typeof subjectSchema>

const id = z.string().min(1)
const revision = z.number().int().positive()
const context = z.object({
  kind: z.enum(['agreement', 'opportunity']),
  title: z.object({ en: z.string(), fr: z.string() }),
  opensAt: z.iso.datetime(),
  closesAt: z.iso.datetime(),
})
const form = z.object({ formId: id, revision, definition: surveyV6Schema })
const bundle = z.object({ subject: subjectSchema, forms: z.array(form).min(1) })
export const publicationSchema = z.object({
  publicationId: id,
  agencyId: id,
  link: z.object({ contextId: id, organizationId: id }),
  context,
  bundles: z.array(bundle),
})
export type ApplicantPublication = z.infer<typeof publicationSchema>
export const publicationsSchema = z.array(publicationSchema)
export type ApplicantBundle = z.infer<typeof bundle>

const formAnswer = z.object({ formId: id, answers: answersSchema })
export const draftSchema = z.object({
  id, revision, publicationId: id,
  forms: z.array(formAnswer),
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
  submissionId: id, revision, context, submittedAt: z.iso.datetime(),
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
  return `/api/business/organizations/${encodeURIComponent(organizationId)}/${collection}`
}

export type ApplicantTarget = {
  organizationId: string
  contextId: string
  agencyId?: string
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
  if (target.agencyId) parameters.set('agencyId', target.agencyId)
  const search = parameters.toString()
  return `${subjectApi(target)}/${suffix}${search ? `?${search}` : ''}`
}

export function applicantStatus(error: unknown) {
  return error instanceof Error && 'statusCode' in error ? error.statusCode : undefined
}

export function recordPath(publication: ApplicantPublication) {
  const collection = publication.context.kind === 'agreement' ? '/agreements' : '/funding'
  return `${collection}/${encodeURIComponent(publication.link.contextId)}`
}

export function bundlePath(publication: ApplicantPublication, bundle: ApplicantBundle) {
  const root = recordPath(publication)
  switch (bundle.subject) {
    case 'agreement': return `${root}/forms/${encodeURIComponent(bundle.forms[0]?.formId ?? '')}`
    case 'claim': return `${root}/claims`
    case 'forecast': return `${root}/forecasts`
    case 'application': return `${root}/apply`
  }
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
const followUpPayload = z.discriminatedUnion('action', [
  z.object({ action: z.literal('record-linked') }),
  z.object({ action: z.literal('return-offered'), ...returnId, message }),
  z.object({ action: z.literal('return-withdrawn'), ...returnId }),
  z.object({ action: z.literal('return-confirmed'), ...returnId }),
  z.object({ action: z.literal('return-pickup'), ...returnId }),
  z.object({ action: z.literal('information-requested'), ...questionId, message }),
  z.object({ action: z.literal('information-closed'), ...questionId }),
  z.object({ action: z.literal('information-reply'), ...questionId, message }),
])
export const followUpsSchema = z.object({
  revision, sequence: z.number().int().nonnegative(), linkId: id, linkRevision: revision,
  nativeId: id.nullable(), nativeSubmissionId: id.nullable(),
  entries: z.array(z.object({ revision, sequence: revision, payload: followUpPayload, createdAt: z.iso.datetime() })),
})
export type ApplicantFollowUpAction = Extract<z.infer<typeof followUpPayload>, { action: 'return-pickup' | 'information-reply' }>
export type ApplicantReceipt = z.infer<typeof receiptSchema>

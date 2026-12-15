import { answersSchema, attachmentMetadataSchema, centsText, surveyV6Schema } from '@gcs-ssc-portal-portail/forms'
import { formatMoney } from '@gcs-ssc-portal-portail/forms/money'
import { readRouteId, routeRecordId } from 'portal-portail-record-ids'
import type { LocationQuery } from 'vue-router'
import { z } from 'zod'
import { applicationChecksSchema } from '../../../shared/applicationChecks'
import type { Locale } from '../locales/common'
import { reportCopy } from '../locales/opportunityReports'
import { productionId } from './production'
import { submissionStatus } from './submission-status'

export const reportPageNumber = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().max(10000000)).default(1)

export function reportSelection(query: LocationQuery) {
  const page = reportPageNumber.safeParse(query.reportPage).data
  const submissionId = query.submission === undefined ? undefined
    : productionId.safeParse(readRouteId('submission', query.submission)).data ?? ''
  return { page, submissionId }
}

export function reportLocation(
  { query, hash }: { query: LocationQuery; hash: string },
  { page, submissionId }: { page: number; submissionId?: string },
) {
  const next = { ...query }
  if (page > 1) next.reportPage = String(page)
  else delete next.reportPage
  if (submissionId) next.submission = routeRecordId('submission', submissionId)
  else delete next.submission
  return { query: next, hash }
}

const count = z.number().int().nonnegative()
export const activity = z.object({ activations: count, starts: count, inProgress: count, submitted: count, withdrawn: count, cancelled: count })
export function completion(value: z.infer<typeof activity>) {
  return value.starts ? value.submitted / value.starts : undefined
}

export const reportEntry = z.object({
  id: z.string(), organizationId: z.string(), revision: count, contextRevision: count, applicationRevision: count.nullish(),
  publicationId: z.string(), submittedAt: z.iso.datetime(),
  state: z.enum(['submitted', 'withdrawn', 'cancelled']), status: submissionStatus.nullable(),
})
export const reportPage = z.object({ entries: z.array(reportEntry), more: z.boolean() })
export const reportDetail = reportEntry.extend({
  items: z.array(z.object({
    formId: productionId, formRevision: count,
    definition: surveyV6Schema, answers: answersSchema,
    attachments: z.array(attachmentMetadataSchema.extend({ answerId: z.string().min(1) })).optional(),
  })),
  applicationChecks: applicationChecksSchema.optional(),
})
export type ReportDetail = z.infer<typeof reportDetail>
export type ExportKind = 'answers' | 'checks'

export function reportCheckValue(value: string | number | boolean, locale: Locale) {
  if (typeof value === 'boolean') return value ? reportCopy[locale].yes : reportCopy[locale].no
  if (typeof value === 'string') return value
  return formatMoney(centsText(BigInt(value)), locale)
}

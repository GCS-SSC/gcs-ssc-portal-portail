import { readRouteId } from 'portal-portail-record-ids'
import type { LocationQuery } from 'vue-router'
import { z } from 'zod'
import { applicationChecksSchema } from '../../../shared/applicationChecks'
import { productionId } from './production'
import { submissionStatus } from './submission-status'

export const reportPageNumber = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().max(10000000)).default(1)

export function reportSelection(query: LocationQuery) {
  const page = reportPageNumber.safeParse(query.reportPage).data
  const submissionId = query.submission === undefined ? undefined
    : productionId.safeParse(readRouteId('submission', query.submission)).data ?? ''
  return { page, submissionId }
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
    formId: z.string(), formRevision: count,
    definition: z.object({ questions: z.array(z.object({
      id: z.string(), label: z.object({ en: z.string(), fr: z.string() }),
    })) }),
    answers: z.record(z.string(), z.json()),
  })),
  applicationChecks: applicationChecksSchema.optional(),
})
export type ReportDetail = z.infer<typeof reportDetail>
export type ExportKind = 'answers' | 'checks'

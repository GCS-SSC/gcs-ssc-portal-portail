import { answersSchema, attachmentMetadataSchema, designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import { displayRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { applicationChecksSchema } from '../../../shared/applicationChecks'
import { opportunityDetailsSchema } from '../../../shared/opportunitySetup'
import { bilingualName, financialYear, productionId, productionRevision, publicationSubject } from './production'
import { submissionStatus } from './submission-status'

export const receiptSummary = z.object({
  id: productionId, revision: productionRevision, subject: publicationSubject,
  organizationId: productionId, organizationName: z.string(), contextId: productionId, contextTitle: bilingualName,
  submittedAt: z.iso.datetime(), itemCount: productionRevision, firstTitle: bilingualName,
  status: submissionStatus.nullable(), submissionState: z.enum(['submitted', 'withdrawn', 'cancelled']),
  requestsPending: z.boolean(), terminal: z.boolean(),
})
export type ReceiptSummary = z.infer<typeof receiptSummary>

const followUpSequence = z.number().int().min(0).max(2147483647)
export const receiptDetail = receiptSummary.extend({
  sequence: followUpSequence,
  applicationChecks: applicationChecksSchema.nullish(), eligibility: opportunityDetailsSchema.shape.eligibility.nullable(),
  items: z.array(z.object({
    itemId: productionId, formId: productionId, formRevision: productionRevision,
    definition: designerSurveySchema, answers: answersSchema,
    attachments: z.array(attachmentMetadataSchema.extend({ answerId: z.string() })).optional(),
    balanceContext: financialYear.optional(),
  })).min(1),
}).refine(receipt => receipt.items.length === receipt.itemCount)
export type ReceiptDetail = z.infer<typeof receiptDetail>

export const statusChange = z.strictObject({
  submissionId: productionId, revision: productionRevision, expectedSequence: followUpSequence,
  expectedStatus: submissionStatus.nullable(), status: submissionStatus,
})
export type StatusChange = z.infer<typeof statusChange>

export function receiptReference(receipt: Pick<ReceiptSummary, 'subject' | 'id'>) {
  const { subject } = receipt
  return displayRecordId(subject === 'claim' || subject === 'forecast' ? subject : 'submission', receipt.id)
}

function sameStatus(left: ReceiptSummary['status'], right: ReceiptSummary['status']) {
  return left === right || (left !== null && right !== null && left.colour === right.colour && left.terminal === right.terminal
    && left.label.en === right.label.en && left.label.fr === right.label.fr)
}

export function reconcileStatus(change: StatusChange, current: Pick<ReceiptDetail, 'id' | 'revision' | 'sequence' | 'submissionState' | 'status'>) {
  if (current.id !== change.submissionId || current.revision !== change.revision
    || current.sequence !== change.expectedSequence || current.submissionState !== 'submitted') return 'changed'
  if (sameStatus(current.status, change.status)) return 'saved'
  return sameStatus(current.status, change.expectedStatus) ? 'retry' : 'changed'
}

export function reviewedDefinition({ definition, balanceContext }: ReceiptDetail['items'][number]) {
  if (!balanceContext) return definition
  const { agreementValue, alreadyClaimed, asOf } = balanceContext.balance
  return {
    ...definition,
    questions: definition.questions.map(question => question.type === 'claim' || question.type === 'forecast'
      ? { ...question, config: { ...question.config, agreementValue, alreadyClaimed, asOf } }
      : question),
  }
}

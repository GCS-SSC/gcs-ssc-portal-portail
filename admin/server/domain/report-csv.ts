import { displayRecordId } from 'portal-portail-record-ids'
import { baseQuestionId } from '@gcs-ssc-portal-portail/forms'
import { z } from 'zod'
import { applicationChecksSchema } from '../../../shared/applicationChecks'
import { reportEntry } from '../../app/domain/opportunityReports'
import type { ExportKind } from '../../app/domain/opportunityReports'

export const reportExport = reportEntry.extend({
  items: z.array(z.object({
    formId: z.string(), formRevision: reportEntry.shape.revision,
    definition: z.object({ questions: z.array(z.object({
      id: z.string(), label: z.object({ en: z.string(), fr: z.string() }),
    })) }),
    answers: z.record(z.string(), z.json()),
  })),
  applicationChecks: applicationChecksSchema.optional(),
})

function line(values: unknown[]) {
  return values.map(value => {
    const raw = String(value ?? '')
    const safe = /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')
}

const checks = ['eligible', 'legalName', 'organizationType', 'registeredAddress', 'confirmed', 'amountCents', 'spendingLocation'] as const

export function reportCsv(records: z.infer<typeof reportExport>[], kind: ExportKind) {
  const rows = [line(['application', 'revision', ...kind === 'checks' ? ['applicationRevision', ...checks] : [
    'organization', 'publication', 'contextRevision', 'applicationRevision', 'submittedAt', 'state', 'statusEn', 'statusFr',
    'form', 'formRevision', 'question', 'answerKey', 'labelEn', 'labelFr', 'answerJson',
  ]])]
  for (const record of records) {
    const key = [displayRecordId('submission', record.id), record.revision]
    if (kind === 'checks') {
      rows.push(line([...key, record.applicationRevision, ...checks.map(field => record.applicationChecks?.[field])]))
      continue
    }
    const common = [...key, displayRecordId('organization', record.organizationId), displayRecordId('publication', record.publicationId),
      record.contextRevision, record.applicationRevision, record.submittedAt, record.state, record.status?.label.en, record.status?.label.fr]
    for (const item of record.items) {
      const prefix = [...common, displayRecordId('form', item.formId), item.formRevision]
      const entries = Object.entries(item.answers)
      if (!entries.length) rows.push(line([...prefix, '', '', '', '', '']))
      for (const [answerKey, value] of entries) {
        const question = baseQuestionId(answerKey)
        const label = item.definition.questions.find(field => field.id === question)?.label
        rows.push(line([...prefix, question, answerKey, label?.en, label?.fr, JSON.stringify(value)]))
      }
    }
  }
  return '\uFEFF' + rows.join('\r\n') + '\r\n'
}

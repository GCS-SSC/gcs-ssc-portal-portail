import { expect, test } from 'bun:test'
import { displayRecordId } from 'portal-portail-record-ids'
import { auditRecordReferences } from '../app/domain/audit-record-references'
import { completion, reportDetail, reportSelection } from '../app/domain/opportunityReports'
import { reportCsv } from '../server/domain/report-csv'

const record = reportDetail.parse({
  id: '1261', organizationId: '1262', publicationId: '1263', revision: 2, contextRevision: 3, applicationRevision: 7,
  submittedAt: '2026-02-03T00:00:00.000Z', state: 'withdrawn', status: null,
  applicationChecks: { eligible: true, legalName: '  =1+2', amountCents: 0, confirmed: false },
  items: [{
    formId: '1264', formRevision: 4, definition: { questions: [{ id: 'q', label: { en: '@formula', fr: 'Test, "oui"' } }] },
    answers: { 'q@1': false, 'q@2': ['private', 'answer'] },
  }],
})

test('completion distinguishes no starts from zero completions', () => {
  const empty = { activations: 0, starts: 0, submitted: 0, cancelled: 0, withdrawn: 0, inProgress: 0 }
  expect(completion(empty)).toBeUndefined()
  expect(completion({ ...empty, starts: 2 })).toBe(0)
  expect(completion({ ...empty, starts: 2, submitted: 1, withdrawn: 1 })).toBe(0.5)
})

test('answers retain revisions, repeated keys and JSON across page boundaries and escape spreadsheet cells', () => {
  const csv = reportCsv(Array.from({ length: 21 }, (_, i) => ({ ...record, id: String(1261 + i) })), 'answers')
  expect(csv.trim().split('\r\n')).toHaveLength(43)
  expect(csv).toContain(displayRecordId('submission', '1281'))
  expect(csv).toContain('"4","q","q@1","\'@formula","Test, ""oui""","false"')
  expect(csv).toContain('"3","7","2026-02-03T00:00:00.000Z"')
  expect(csv).toContain('q@2')
  expect(csv).toContain('private')
  expect(csv).not.toContain('=1+2')
})

test('checks allowlist excludes form data and preserves false and zero', () => {
  const csv = reportCsv([record], 'checks')
  expect(csv).toContain('"\'  =1+2"')
  expect(csv).toContain('"false","0"')
  expect(csv).not.toContain('private')
  expect(csv).not.toContain('withdrawn')
})

test('export audit targets use opportunity references', () => {
  for (const kind of ['checks', 'answers']) {
    expect(auditRecordReferences('public.admin_access_audit', { action: 'application.export.' + kind, target_id: '1261' }).target_id)
      .toBe(displayRecordId('opportunity', '1261'))
  }
})

test('report URLs use one canonical page and one typed receipt reference', () => {
  const submission = displayRecordId('submission', '1261')
  expect(reportSelection({ page: '7' })).toEqual({ page: 1, submissionId: undefined })
  expect(reportSelection({ reportPage: '10000000', submission })).toEqual({ page: 10000000, submissionId: '1261' })
  for (const value of ['0', '1e1', '10000001', '', null, ['1', '2']]) {
    expect(reportSelection({ reportPage: value }).page).toBeUndefined()
  }
  for (const value of ['1261', displayRecordId('form', '1261'), displayRecordId('submission', '..'), '', null, [submission, submission]]) {
    expect(reportSelection({ submission: value }).submissionId).toBe('')
  }
})

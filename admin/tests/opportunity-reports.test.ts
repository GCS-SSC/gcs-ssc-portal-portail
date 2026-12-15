import { expect, test } from 'bun:test'
import { communityAccess } from './fixtures/forms'
import { displayRecordId } from 'portal-portail-record-ids'
import { auditRecordReferences } from '../app/domain/audit-record-references'
import { completion, reportCheckValue, reportDetail, reportLocation, reportSelection } from '../app/domain/opportunityReports'
import { reportCsv, reportExport } from '../server/domain/report-csv'

const record = reportExport.parse({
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

test('receipt and paging destinations retain the fragment and unrelated catalogue values', () => {
  const query = {
    agency: displayRecordId('agency', '12'), opportunity: displayRecordId('opportunity', '25'), section: 'submissions',
    page: '3', q: 'a & b', sort: 'name', filter: ['north', 'south'],
  }
  const hash = '#report-results'
  const second = reportLocation({ query, hash }, { page: 2 })
  expect(second).toEqual({ query: { ...query, reportPage: '2' }, hash })
  const receipt = reportLocation(second, { page: 2, submissionId: '1261' })
  expect(receipt).toEqual({ query: { ...query, reportPage: '2', submission: displayRecordId('submission', '1261') }, hash })
  expect(reportLocation(receipt, { page: 2 })).toEqual(second)
  expect(reportLocation(second, { page: 1 })).toEqual({ query, hash })
})

test('receipt detail retains pinned bilingual fields and per-answer upload metadata in submission order', () => {
  const file = { id: 'attachment-1', name: 'East.pdf', type: 'application/pdf', size: 0 }
  const items = ['1265', '1264'].map(formId => ({
    formId, formRevision: 4, definition: communityAccess,
    answers: { q_2: '0', q_11: 'north', 'q_10@r_a': JSON.stringify([file]) },
    attachments: [{ ...file, answerId: 'q_10@r_a' }],
  }))
  const detail = reportDetail.parse({ ...record, items })
  expect(detail.items.map(item => item.formId)).toEqual(['1265', '1264'])
  expect(detail.items[0]?.definition).toEqual(communityAccess)
  expect(detail.items[0]?.attachments).toEqual(items[0]?.attachments)
  expect(detail.items[0]?.answers).toEqual(items[0]?.answers)
  expect(detail.applicationChecks).toMatchObject({ confirmed: false, amountCents: 0 })
  expect(reportDetail.safeParse({ ...record, items: [{ ...items[0], attachments: [{ ...file, answerId: 'q_10@r_a', size: -1 }] }] }).success).toBe(false)
  const noUploads = { formId: '1266', formRevision: 1, definition: communityAccess, answers: {} }
  expect(reportDetail.parse({ ...record, items: [noUploads] }).items).toEqual([noUploads])
})

test('application checks localize decisions and exact CAD amounts without changing applicant text', () => {
  expect(reportCheckValue(false, 'fr')).toBe('Non')
  expect(reportCheckValue(true, 'en')).toBe('Yes')
  expect(reportCheckValue(0, 'en')).toBe('CAD 0.00')
  expect(reportCheckValue(5, 'fr')).toBe('0,05 CAD')
  expect(reportCheckValue(9007199254740991, 'en')).toBe('CAD 90,071,992,547,409.91')
  expect(reportCheckValue('0', 'fr')).toBe('0')
})

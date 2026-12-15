import { expect, test } from 'bun:test'
import { displayRecordId } from 'portal-portail-record-ids'
import { receiptDetail, receiptReference, reconcileStatus, reviewedDefinition, statusChange } from '../app/domain/receiptReview'

const status = { label: { en: 'Reviewed', fr: 'Examiné' }, colour: 'blue', terminal: false } as const
const change = { submissionId: '13', revision: 3, expectedSequence: 2, expectedStatus: null, status }
const receipt = { id: '13', revision: 3, sequence: 2, submissionState: 'submitted', status } as const

test('status changes require an explicit prior status and positive receipt revision', () => {
  expect(statusChange.parse(change)).toEqual(change)
  expect(statusChange.parse({ ...change, expectedStatus: status }).expectedStatus).toEqual(status)
  for (const invalid of [{ revision: 0 }, { expectedSequence: -1 }, { expectedSequence: undefined }, { expectedStatus: undefined }, { expectedStatus: { terminal: true } }, { items: [] }])
    expect(statusChange.safeParse({ ...change, ...invalid }).success).toBe(false)
})

test('an uncertain write is confirmed only for the reviewed receipt, lifecycle and full status', () => {
  expect(reconcileStatus(change, receipt)).toBe('saved')
  expect(reconcileStatus(change, { ...receipt, status: null })).toBe('retry')
  expect(reconcileStatus(change, { ...receipt, sequence: 3, status: null })).toBe('changed')
  expect(reconcileStatus(change, { ...receipt, sequence: 3 })).toBe('changed')
  for (const other of [{ ...status, label: { ...status.label, fr: 'En attente' } }, { ...status, terminal: true },
    { ...status, colour: 'green' as const }]) {
    expect(reconcileStatus(change, { ...receipt, status: other })).toBe('changed')
    expect(reconcileStatus({ ...change, expectedStatus: other }, { ...receipt, status: other })).toBe('retry')
  }
  expect(reconcileStatus(change, { ...receipt, id: '14' })).toBe('changed')
  expect(reconcileStatus(change, { ...receipt, revision: 4 })).toBe('changed')
  expect(reconcileStatus(change, { ...receipt, submissionState: 'withdrawn' })).toBe('changed')
})

test('receipt references match the applicant’s subject', () => {
  for (const subject of ['claim', 'forecast', 'application', 'agreement'] as const) {
    const kind = subject === 'application' || subject === 'agreement' ? 'submission' : subject
    expect(receiptReference({ id: '13', subject })).toBe(displayRecordId(kind, '13'))
  }
})

test('review keeps the pinned order and cadence with the submitted fiscal balance and metadata', () => {
  const title = { en: 'Costs', fr: 'Coûts' }
  const balance = {
    currency: 'CAD', agreementValue: '600.00', alreadyClaimed: '0.00', asOf: '2026-04-01T00:00:00Z',
    periodStart: '2026-04', categories: [],
  }
  const definition = {
    schemaVersion: 6, title, questions: [
      { id: 'total', type: 'forecast', label: title, required: true, config: { ...balance, cadence: 'quarterly' } },
      { id: 'proof', type: 'upload', label: title, required: false },
    ], pages: [{ id: 'report', title, questionIds: ['total', 'proof'], groups: [], branches: [] }],
  }
  const file = { id: 'one', name: 'proof.pdf', size: 0, type: 'application/pdf' }
  const item = {
    itemId: 'z', formId: 'z', formRevision: 2, definition,
    answers: { proof: JSON.stringify([file]) }, attachments: [{ ...file, answerId: 'proof' }],
    balanceContext: { fiscalYearId: '42', balance: { ...balance, alreadyClaimed: '15.00' }, lines: [] },
  }
  const record = {
    ...receipt, subject: 'forecast', submittedAt: '2026-05-01T00:00:00Z', contextTitle: title, contextId: '1',
    organizationId: '2', organizationName: 'Test', firstTitle: title, requestsPending: false, terminal: false,
    itemCount: 2, items: [item, { ...item, formId: 'a', itemId: 'a', balanceContext: undefined }],
  }
  expect(receiptDetail.safeParse({ ...record, items: [item] }).success).toBe(false)
  const { items } = receiptDetail.parse(record)
  expect(items.map(entry => entry.formId)).toEqual(['z', 'a'])
  expect(items[0].attachments).toEqual(item.attachments)
  expect(reviewedDefinition(items[0]).questions[0]).toMatchObject({ config: { cadence: 'quarterly', alreadyClaimed: '15.00' } })
  expect(items[0].definition.questions[0]).toMatchObject({ config: { alreadyClaimed: '0.00' } })
  expect(reviewedDefinition(items[1])).toEqual(items[1].definition)
})

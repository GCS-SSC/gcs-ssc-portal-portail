import { expect, test } from 'bun:test'
import { opportunitySummaryWrite, referenceUsed, summaryDirty } from '../app/domain/opportunitySummary'
import { sharedOpportunity, sharedOpportunityWrite } from '../app/domain/production'

const title = { en: 'Trees', fr: 'Arbres' }
const summary = { title, streamIds: ['1', '2'], businessReference: 'Trees-1', supportEmail: 'help@example.org' }
const window = { opensAt: '2027-01-01T00:00:00Z', closesAt: '2027-03-01T00:00:00Z' }
const information = { maximumCents: 0, summary: title, supportSkipped: true }
const item = sharedOpportunity.parse({ id: '3', revision: 4, context: {
  ...summary, ...window, information: { ...information, funder: { id: '6', title } }, kind: 'opportunity', streams: [{ id: '1', title }],
} })

test('one unscheduled opportunity can cover multiple streams and requires a valid contact', () => {
  const input = opportunitySummaryWrite('3', summary)
  expect(JSON.parse(JSON.stringify(sharedOpportunityWrite.parse(input)))).toEqual({ ...summary, id: '3', expectedRevision: 0 })
  for (const change of [{ supportEmail: 'bad' }, { businessReference: ' ' }, { streamIds: [] }]) {
    expect(sharedOpportunityWrite.safeParse({ ...input, ...change }).success).toBe(false)
  }
})
test('summary correction replaces all fields while retaining the record, listing and dates', () => {
  const changed = { ...summary, businessReference: 'Trees-2' }
  expect(sharedOpportunityWrite.parse(opportunitySummaryWrite('3', changed, item))).toEqual({
    ...changed, id: '3', expectedRevision: 4, window, information: { ...information, funderId: '6' },
  })
  expect(referenceUsed([item], '  TREES-1 ')).toBe(true)
  expect(referenceUsed([item], 'trees-1', '3')).toBe(false)
})

test('guard only an open summary with changes to submitted fields or stream membership', () => {
  const original = { ...title, businessReference: summary.businessReference, supportEmail: summary.supportEmail, streamIds: ['1', '2'] }
  const blank = { en: '', fr: '', businessReference: '', supportEmail: '', streamIds: [] }
  expect(summaryDirty(original, undefined)).toBe(false)
  expect(summaryDirty(blank, blank)).toBe(false)
  expect(summaryDirty({ ...blank, en: 'New' }, blank)).toBe(true)
  expect(summaryDirty({ ...blank, streamIds: ['1'] }, blank)).toBe(true)
  for (const change of [{ en: '' }, { fr: ' ' }, { businessReference: 'Other' }, { supportEmail: 'invalid' },
    { streamIds: ['2'] }, { streamIds: ['1', '3'] }, { streamIds: ['1', '1'] }]) {
    expect(summaryDirty({ ...original, ...change }, original)).toBe(true)
  }
  expect(summaryDirty({ ...original, streamIds: ['2', '1'] }, original)).toBe(false)
})

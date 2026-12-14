import { expect, test } from 'bun:test'
import { activity, completion, reportEntry } from '../app/domain/opportunityReports'
import { reportCsv } from '../server/domain/report-csv'

test('an authorized allocation followed by a failed save leaves completion undefined', () => {
  const counts = { activations: 1, starts: 0, inProgress: 0, submitted: 0, cancelled: 0, withdrawn: 0 }
  expect(activity.parse(counts)).toEqual(counts)
  expect(completion(activity.parse(counts))).toBeUndefined()
})

test('the checks export identifies the application version independently of receipt revision', () => {
  const entry = reportEntry.parse({
    id: '1261', organizationId: '1262', publicationId: '1263', revision: 2, contextRevision: 3,
    applicationRevision: 7, submittedAt: '2026-02-03T00:00:00.000Z', state: 'submitted', status: null,
  })
  const [header, row] = reportCsv([{ ...entry, items: [] }], 'checks').split('\r\n')
  expect(header).toContain('"revision","applicationRevision","eligible"')
  expect(row).toContain('"2","7",')
})

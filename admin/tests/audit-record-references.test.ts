import { expect, test } from 'bun:test'
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { auditRecordReferences } from '../app/domain/audit-record-references'

test('renders tracked keys as references without changing revision and status values', () => {
  const data = { id: '2000', organization_id: '2001', actor_id: '2002', revision: '2', terminal: false }
  expect(auditRecordReferences('business.submissions', data)).toEqual({
    id: displayRecordId('submission', 2000),
    organization_id: displayRecordId('organization', 2001),
    actor_id: displayRecordId('person', 2002),
    revision: '2',
    terminal: false,
  })
  expect(auditRecordReferences('public.portal_subject_grant', { record_id: '1304', kind: 'agreement' }).record_id)
    .toBe(displayRecordId('agreement', 1304))
  expect(auditRecordReferences('business.exports', { sequence: '12' }).sequence).toBe(displayRecordId('audit', 12))
  expect(data.id).toBe('2000')
})

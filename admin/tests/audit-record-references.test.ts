import { expect, test } from 'bun:test'
import { displayRecordId } from 'portal-portail-record-ids'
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
  expect(auditRecordReferences('business.submission_evidence', { sequence: '12' }).sequence).toBe(displayRecordId('audit', 12))
  expect(data.id).toBe('2000')
})

test('shared funding audit details use the references shown by the owning screen', () => {
  const fields = { id: '1312', agency_id: '1301', revision: '2' }
  const agency = displayRecordId('agency', fields.agency_id)
  expect(auditRecordReferences('business.opportunities', fields)).toEqual({
    id: displayRecordId('opportunity', fields.id), agency_id: agency, revision: '2',
  })
  expect(auditRecordReferences('business.funding_records', fields).id).toBe(displayRecordId('record', fields.id))
  expect(auditRecordReferences('business.forms', { form_id: '1308' }).form_id).toBe(displayRecordId('form', '1308'))
  expect(auditRecordReferences('business.contexts', { context_id: '1304' }).context_id).toBe(displayRecordId('context', '1304'))
})

test('Admin publication activity and Portal publication evidence use the same reference', () => {
  const target = displayRecordId('publication', '1313')
  expect(auditRecordReferences('business.publications', { id: '1313', sequence: '2' })).toEqual({ id: target, sequence: '2' })
  expect(auditRecordReferences('public.admin_access_audit', { action: 'publication.record', target_id: '1313' }).target_id)
    .toBe(target)
  expect(auditRecordReferences('public.admin_access_audit', { action: 'publication.distribute', target_id: 'command' }).target_id)
    .toBe(displayRecordId('record', 'command'))
  expect(auditRecordReferences('public.admin_access_audit', { action: 'category.create', target_id: '1302' }).target_id)
    .toBe(displayRecordId('category', '1302'))
})

test.each([
  'opportunity.save', 'application.save', 'application.publish', 'application.unpublish',
  'application.export.answers', 'application.export.checks',
])('%s identifies the opportunity in Admin audit details', (action) => {
  expect(auditRecordReferences('public.admin_access_audit', { action, target_id: '1312' })).toEqual({
    action, target_id: displayRecordId('opportunity', '1312'),
  })
})

test('application setup audit keys retain the revision alongside agency and opportunity references', () => {
  expect(auditRecordReferences('business.application_setups', {
    agency_id: '1301', opportunity_id: '1312', revision: '3',
  })).toEqual({
    agency_id: displayRecordId('agency', '1301'), opportunity_id: displayRecordId('opportunity', '1312'), revision: '3',
  })
})

test('application starts identify the allocated draft and its publication', () => {
  expect(auditRecordReferences('business.application_starts', { draft_id: '1314', publication_id: '1313' })).toEqual({
    draft_id: displayRecordId('draft', '1314'), publication_id: displayRecordId('publication', '1313'),
  })
})

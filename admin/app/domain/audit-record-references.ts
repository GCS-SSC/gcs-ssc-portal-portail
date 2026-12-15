import { displayRecordId } from 'portal-portail-record-ids'
import type { RecordKind } from 'portal-portail-record-ids'

const primaryKinds: Record<string, RecordKind> = {
  'public.admin_agency': 'agency',
  'public.agency_integration_connection': 'source',
  'public.agency_integration_key': 'key',
  'public.portal_organization': 'organization',
  'business.opportunities': 'opportunity',
  'business.publications': 'publication',
  'business.other_form_categories': 'category',
  'business.drafts': 'draft',
  'business.submissions': 'submission',
  'public.admin_access_audit': 'audit',
  'public.portal_access_audit': 'audit',
}

const fieldKinds: Record<string, RecordKind> = {
  agency_id: 'agency', actor_id: 'person', user_id: 'person', organization_id: 'organization',
  form_id: 'form', context_id: 'context', publication_id: 'publication', submission_id: 'submission',
  connection_id: 'source', opportunity_id: 'opportunity', draft_id: 'draft',
}

const targetKinds = new Map<string, RecordKind>([
  ['agency.create', 'agency'],
  ['agency.rename', 'agency'],
  ['key.issue', 'key'],
  ['key.revoke', 'key'],
  ['account.create', 'person'],
  ['root.provision', 'person'],
  ['grant.set.viewer', 'person'],
  ['grant.set.editor', 'person'],
  ['grant.set.administrator', 'person'],
  ['grant.revoke', 'person'],
  ['publication.record', 'publication'],
  ['opportunity.save', 'opportunity'],
  ['application.save', 'opportunity'],
  ['application.publish', 'opportunity'],
  ['application.unpublish', 'opportunity'],
  ['application.export.answers', 'opportunity'],
  ['application.export.checks', 'opportunity'],
  ['category.create', 'category'],
])

export function auditRecordReferences(relation: string, fields: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(fields).map(([field, value]) => {
    const kind = field === 'id' ? primaryKinds[relation] ?? 'record'
      : field === 'record_id' && (fields.kind === 'agreement' || fields.kind === 'opportunity') ? fields.kind
      : field === 'target_id' && relation === 'public.admin_access_audit' && typeof fields.action === 'string'
        ? targetKinds.get(fields.action) ?? 'record'
      : field === 'sequence' && relation !== 'business.publications' ? 'audit'
      : fieldKinds[field] ?? (field.endsWith('_id') ? 'record' : undefined)
    return [field, kind && (typeof value === 'string' || typeof value === 'number') ? displayRecordId(kind, value) : value]
  }))
}

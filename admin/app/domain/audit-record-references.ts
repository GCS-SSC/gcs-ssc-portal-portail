import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import type { RecordKind } from '@gcs-ssc-portal-portail/record-ids'

const primaryKinds: Record<string, RecordKind> = {
  'public.admin_agency': 'agency',
  'public.agency_integration_connection': 'source',
  'public.agency_integration_key': 'key',
  'public.portal_organization': 'organization',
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
  connection_id: 'source', source_id: 'source', native_id: 'intake', native_submission_id: 'intake',
}

export function auditRecordReferences(relation: string, fields: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(fields).map(([field, value]) => {
    const kind = field === 'id' ? primaryKinds[relation] ?? 'record'
      : field === 'record_id' && (fields.kind === 'agreement' || fields.kind === 'opportunity') ? fields.kind
      : field === 'sequence' || field === 'export_sequence' ? 'audit'
      : fieldKinds[field] ?? (field.endsWith('_id') ? 'record' : undefined)
    return [field, kind && (typeof value === 'string' || typeof value === 'number') ? displayRecordId(kind, value) : value]
  }))
}

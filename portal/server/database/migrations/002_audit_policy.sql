SELECT audit.track_table('business.links', 'agency_id', ARRAY['agency_id', 'link_id', 'revision'], ARRAY['active']);
SELECT audit.track_table('business.forms', 'agency_id', ARRAY['agency_id', 'form_id', 'revision'], ARRAY[]::text[]);
SELECT audit.track_table('business.contexts', 'agency_id', ARRAY['agency_id', 'context_id', 'revision'], ARRAY[]::text[]);
SELECT audit.track_table('business.other_form_categories', 'agency_id', ARRAY['agency_id', 'id'], ARRAY[]::text[]);
SELECT audit.track_table('business.funding_records', 'agency_id', ARRAY['agency_id', 'id', 'revision'], ARRAY[]::text[]);
SELECT audit.track_table('public.portal_organization', 'id', ARRAY['id'], ARRAY[]::text[]);
SELECT audit.track_table('public.portal_membership', 'organization_id', ARRAY['organization_id', 'user_id'], ARRAY['role']);
SELECT audit.track_table('public.portal_subject_grant', 'organization_id', ARRAY['organization_id', 'user_id', 'agency_id', 'kind', 'record_id', 'subject'], ARRAY['role']);
SELECT audit.track_table('business.publications', 'organization_id', ARRAY['agency_id', 'id'], ARRAY['sequence']);
SELECT audit.track_table('business.drafts', 'organization_id', ARRAY['id'], ARRAY['revision']);
SELECT audit.track_table('business.submissions', 'organization_id', ARRAY['id'], ARRAY['revision', 'sequence']);
SELECT audit.track_table('public.portal_invitation', 'organization_id', ARRAY['id'], ARRAY['accepted_at', 'revoked_at']);
SELECT audit.track_table('public.portal_access_audit', 'organization_id', ARRAY['id'], ARRAY['actor_id', 'action', 'target_id']);

CREATE FUNCTION audit.submission_organization(row_data jsonb) RETURNS text
LANGUAGE sql STABLE STRICT SET search_path = pg_catalog AS $$
  SELECT organization_id FROM business.submissions WHERE id = row_data ->> 'submission_id'
$$;

REVOKE ALL ON FUNCTION audit.submission_organization(jsonb) FROM PUBLIC;

SELECT audit.track_table('business.submission_evidence', NULL, ARRAY['submission_id', 'revision'], ARRAY[]::text[], 'audit.submission_organization(jsonb)');
SELECT audit.track_table('business.follow_ups', NULL, ARRAY['submission_id', 'sequence'], ARRAY['revision'], 'audit.submission_organization(jsonb)');

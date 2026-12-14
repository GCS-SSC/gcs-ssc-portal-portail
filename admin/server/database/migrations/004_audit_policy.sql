SELECT audit.track_table('public.admin_agency', 'id', ARRAY['id'], ARRAY[]::text[]);
SELECT audit.track_table('public.admin_agency_grant', 'agency_id', ARRAY['agency_id', 'user_id'], ARRAY['role']);
SELECT audit.track_table('public.agency_integration_connection', 'agency_id', ARRAY['id'], ARRAY[]::text[]);
SELECT audit.track_table('public.agency_integration_key', 'agency_id', ARRAY['id'], ARRAY['revoked_at']);
SELECT audit.track_table('business.manual_funding', 'agency_id', ARRAY['agency_id'], ARRAY['revision']);
SELECT audit.track_table('public.admin_access_audit', 'agency_id', ARRAY['id'], ARRAY['actor_id', 'action', 'target_id']);

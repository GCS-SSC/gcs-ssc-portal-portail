DO $$
BEGIN
  IF (SELECT array_agg(tablename::text ORDER BY tablename) FROM pg_tables WHERE schemaname = 'business')
      IS DISTINCT FROM ARRAY['agency_fiscal_years', 'application_setups', 'manual_funding'] THEN
    RAISE EXCEPTION 'Admin must store only staff configuration in business';
  END IF;
  IF NOT has_table_privilege('admin_runtime', 'business.application_setups', 'SELECT')
     OR NOT has_table_privilege('admin_runtime', 'business.application_setups', 'INSERT')
     OR has_any_column_privilege('admin_runtime', 'business.application_setups', 'UPDATE')
     OR has_table_privilege('admin_runtime', 'business.application_setups', 'DELETE, TRUNCATE') THEN
    RAISE EXCEPTION 'Invalid Admin application setup history grants';
  END IF;
END;
$$;

BEGIN;
SET LOCAL ROLE admin_runtime;
INSERT INTO public.admin_agency (id, name_en, name_fr, acronym)
VALUES ('ownership-check', 'Example', 'Exemple', 'EX');
INSERT INTO public.admin_access_audit (agency_id, action, target_id, actor_id) VALUES
  ('ownership-check', 'publication.record', 'test', 'first'),
  ('another-agency', 'publication.record', 'test', 'second'),
  ('ownership-check', 'publication.distribute', 'test', 'first'),
  ('ownership-check', 'opportunity.save', 'test', 'first'),
  ('ownership-check', 'opportunity.save', 'test', 'first');
DO $$
DECLARE
  publication_action text;
BEGIN
  FOREACH publication_action IN ARRAY ARRAY['publication.record', 'publication.distribute'] LOOP
    BEGIN
      INSERT INTO public.admin_access_audit (agency_id, action, target_id, actor_id)
      VALUES ('ownership-check', publication_action, 'test', 'second');
      RAISE EXCEPTION 'Duplicate staff action accepted for %', publication_action;
    EXCEPTION WHEN unique_violation THEN
      NULL;
    END;
  END LOOP;
END;
$$;
INSERT INTO business.agency_fiscal_years (agency_id, year, label, starts_on)
VALUES ('ownership-check', 2026, 'Private label', '2026-04-01');
UPDATE business.agency_fiscal_years SET year = year WHERE agency_id = 'ownership-check';
DELETE FROM business.agency_fiscal_years WHERE agency_id = 'ownership-check';
DO $$
BEGIN
  IF (SELECT count(*) <> 2
       OR count(*) FILTER (WHERE operation = 'INSERT' AND before_scope IS NULL) <> 1
       OR count(*) FILTER (WHERE operation = 'DELETE' AND after_scope IS NULL) <> 1
      FROM audit.change_event
      WHERE relation = 'business.agency_fiscal_years'
        AND (before_scope = 'ownership-check' OR after_scope = 'ownership-check')) THEN
    RAISE EXCEPTION 'Expected one agency-scoped event per fiscal year change';
  END IF;
END;
$$;
INSERT INTO business.manual_funding (agency_id, revision, records)
VALUES ('ownership-check', 1, '[{"kind":"streamCategory"},{"kind":"streamLineItem"}]');
DO $$
BEGIN
  UPDATE business.manual_funding
  SET records = records || '[{"kind":"stream"}]'::jsonb
  WHERE agency_id='ownership-check';
  RAISE EXCEPTION 'Admin accepted a shared funding record';
EXCEPTION WHEN check_violation THEN
  NULL;
END;
$$;
ROLLBACK;

DO $$
BEGIN
  IF EXISTS (SELECT FROM audit.change_event
      WHERE relation = 'business.agency_fiscal_years'
        AND (before_scope = 'ownership-check' OR after_scope = 'ownership-check')) THEN
    RAISE EXCEPTION 'Rolled-back fiscal year evidence persisted';
  END IF;
END;
$$;

DO $$
BEGIN
  IF (SELECT array_agg(tablename::text ORDER BY tablename) FROM pg_tables WHERE schemaname = 'business')
      IS DISTINCT FROM ARRAY['agency_fiscal_years', 'manual_funding'] THEN
    RAISE EXCEPTION 'Admin must store only staff configuration in business';
  END IF;
END;
$$;

BEGIN;
SET LOCAL ROLE admin_runtime;
INSERT INTO public.admin_agency (id, name_en, name_fr, acronym)
VALUES ('ownership-check', 'Example', 'Exemple', 'EX');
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

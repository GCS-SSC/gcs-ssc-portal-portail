DO $$
DECLARE
  relation regclass;
BEGIN
  IF to_regclass('business.links') IS NOT NULL OR to_regclass('business.organization_link_candidates') IS NOT NULL
     OR has_table_privilege('admin_portal_runtime','public.portal_organization','SELECT, INSERT, UPDATE, DELETE')
     OR NOT has_table_privilege('admin_portal_runtime','business.publication_organizations','SELECT')
     OR has_table_privilege('admin_portal_runtime','business.publication_organizations','INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'Invalid organization directory or publication grants';
  END IF;
  FOREACH relation IN ARRAY ARRAY[
    'business.funding_records', 'business.contexts',
    'business.forms', 'business.other_form_categories', 'business.publications'
  ]::regclass[] LOOP
    IF NOT has_table_privilege('admin_portal_runtime', relation, 'INSERT')
       OR NOT has_table_privilege('admin_portal_runtime', relation, 'SELECT')
       OR has_table_privilege('admin_portal_runtime', relation, 'UPDATE, DELETE')
       OR has_table_privilege('portal_runtime', relation, 'SELECT, INSERT, UPDATE, DELETE') THEN
      RAISE EXCEPTION 'Invalid publication role grants for %', relation;
    END IF;
  END LOOP;
  FOREACH relation IN ARRAY ARRAY[
    'business.opportunities', 'business.funding_agency_revisions', 'business.opportunity_streams',
    'business.opportunity_options', 'business.opportunity_objectives',
    'business.opportunity_guidance_links'
  ]::regclass[] LOOP
    IF has_table_privilege('admin_portal_runtime', relation, 'INSERT, UPDATE, DELETE, TRUNCATE')
       OR has_table_privilege('portal_runtime', relation, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
       OR EXISTS (SELECT FROM pg_attribute WHERE attrelid=relation AND attnum>0 AND NOT attisdropped
         AND atttypid IN ('json'::regtype,'jsonb'::regtype)) THEN
      RAISE EXCEPTION 'Invalid relational listing storage or grants for %', relation;
    END IF;
  END LOOP;
  IF NOT has_function_privilege('admin_portal_runtime', 'business.append_opportunity(text,text,integer,jsonb)', 'EXECUTE')
     OR has_function_privilege('portal_runtime', 'business.append_opportunity(text,text,integer,jsonb)', 'EXECUTE')
     OR has_function_privilege('admin_portal_runtime', 'business.insert_listing_items(text,text,integer,jsonb)', 'EXECUTE')
     OR has_function_privilege('admin_portal_runtime', 'business.pin_funding_agency(text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Invalid listing write permissions';
  END IF;
  IF NOT has_table_privilege('admin_portal_runtime', 'business.application_activity', 'SELECT')
     OR has_any_column_privilege('admin_portal_runtime', 'business.application_activity', 'INSERT, UPDATE')
     OR has_table_privilege('admin_portal_runtime', 'business.application_activity', 'DELETE')
     OR has_any_column_privilege('portal_runtime', 'business.application_activity', 'SELECT, INSERT, UPDATE')
     OR has_table_privilege('portal_runtime', 'business.application_activity', 'DELETE')
     OR has_any_column_privilege('admin_portal_runtime', 'business.application_starts', 'SELECT, INSERT, UPDATE')
     OR has_table_privilege('admin_portal_runtime', 'business.application_starts', 'DELETE, TRUNCATE')
     OR has_any_column_privilege('admin_portal_runtime', 'business.drafts', 'SELECT, INSERT, UPDATE')
     OR has_table_privilege('portal_runtime', 'business.application_starts', 'DELETE, TRUNCATE')
     OR EXISTS (
       SELECT FROM pg_attribute
       WHERE attrelid='business.application_starts'::regclass AND attnum > 0 AND NOT attisdropped
         AND (has_column_privilege('portal_runtime', attrelid, attnum, 'UPDATE')
           OR has_column_privilege('portal_runtime', attrelid, attnum, 'SELECT') <> (attname='draft_id')
           OR has_column_privilege('portal_runtime', attrelid, attnum, 'INSERT')
             <> (attname IN ('agency_id', 'organization_id', 'context_id', 'publication_id')))
     ) THEN
    RAISE EXCEPTION 'Invalid application start or draft grants';
  END IF;
  IF NOT has_column_privilege('portal_runtime', 'business.resolved_publications', 'payload', 'SELECT')
     OR has_column_privilege('portal_runtime', 'business.resolved_publications', 'request', 'SELECT')
     OR has_table_privilege('portal_runtime', 'business.resolved_publications', 'INSERT, UPDATE, DELETE')
     OR has_table_privilege('portal_runtime', 'business.submission_evidence', 'UPDATE, DELETE') THEN
    RAISE EXCEPTION 'Invalid Portal grants on publication view or submission evidence';
  END IF;
END;
$$;

BEGIN;
SET LOCAL ROLE admin_portal_runtime;
DO $$
BEGIN
  INSERT INTO business.funding_records (agency_id, id, revision, record)
  VALUES ('ownership-check', 'category', 1, '{"id":"category","kind":"streamCategory"}');
  RAISE EXCEPTION 'Portal accepted an Admin cost category';
EXCEPTION WHEN check_violation THEN
  NULL;
END;
$$;
ROLLBACK;

BEGIN;
INSERT INTO public.portal_organization (id, name) VALUES ('pin-check', 'Publication pin check');
SET LOCAL ROLE admin_portal_runtime;
INSERT INTO business.funding_records (agency_id, id, revision, record)
VALUES ('pin-check', 'agreement', 1, '{"kind":"agreement","id":"agreement","parentId":"stream","title":{"en":"Test","fr":"Essai"}}');
INSERT INTO business.contexts (agency_id, context_id, revision, context)
VALUES ('pin-check', 'agreement', 1, '{"kind":"agreement","agreementRevision":1,"streamId":"stream"}');
INSERT INTO business.forms (agency_id, form_id, revision, definition)
VALUES ('pin-check', 'report', 1, '{"title":{"en":"Report","fr":"Rapport"}}');
DO $$
DECLARE
  base jsonb := '{"contextKind":"agreement","contextRevision":1}';
  pin jsonb;
BEGIN
  FOREACH pin IN ARRAY ARRAY[
    '{"formId":"report","revision":2}'::jsonb,
    '{"formId":"report","revision":1,"definition":{}}'::jsonb
  ] LOOP
    BEGIN
      INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
      VALUES ('pin-check','invalid',1,'pin-check','agreement',base || jsonb_build_object(
        'bundles',jsonb_build_array(jsonb_build_object('subject','agreement','forms',jsonb_build_array(pin)))
      ));
      RAISE EXCEPTION 'Accepted invalid form pin %', pin;
    EXCEPTION WHEN foreign_key_violation THEN
      IF SQLERRM <> 'Invalid publication form reference' THEN RAISE; END IF;
    END;
  END LOOP;
  INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
  VALUES ('pin-check','valid',1,'pin-check','agreement',base || '{"bundles":[{"subject":"claim","forms":[
    {"formId":"report","revision":1},{"formId":"agreement-claim","revision":1,"definition":{"title":{"en":"Claim","fr":"Demande"}}}
  ]}]}'::jsonb);
  IF NOT EXISTS (
    SELECT FROM business.resolved_publications WHERE agency_id='pin-check' AND id='valid'
      AND payload->>'organizationId'='pin-check' AND payload->>'contextId'='agreement' AND NOT (payload ? 'link')
      AND payload #>> '{bundles,0,forms,0,definition,title,en}'='Report'
      AND payload #>> '{bundles,0,forms,1,definition,title,en}'='Claim'
  ) THEN RAISE EXCEPTION 'Publication did not resolve form pins in order'; END IF;
END;
$$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE admin_portal_runtime;
INSERT INTO business.funding_records (agency_id, id, revision, record)
VALUES ('fk-check', 'stream', 1, '{"kind":"stream","id":"stream"}'),
       ('fk-check', 'program', 1, '{"kind":"program","id":"program"}');
DO $$
DECLARE
  listing jsonb := '{
    "kind":"opportunity","title":{"en":"Grant","fr":"Subvention"},"businessReference":"GRANT",
    "supportEmail":"test@example.test","streams":[{"id":"stream","revision":1}],
    "information":{"funder":{"id":"funder","title":{"en":"Test agency","fr":"Organisme de test"}},
      "objectives":[{"en":"One","fr":"Un"},{"en":"Two","fr":"Deux"}],"links":[],"minimumCents":0,"supportSkipped":false}
  }';
  candidate jsonb;
BEGIN
  FOREACH candidate IN ARRAY ARRAY[
    '{"streams":[]}'::jsonb, '{"streams":[{"id":"missing","revision":1}]}'::jsonb,
    '{"streams":[{"id":"program","revision":1}]}'::jsonb
  ] LOOP
    BEGIN
      PERFORM business.append_opportunity('fk-check', 'invalid', 1, listing || candidate);
      RAISE EXCEPTION 'Invalid stream pin accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
  END LOOP;
  FOREACH candidate IN ARRAY ARRAY[
    '{"information":{"funderId":"unresolved"}}'::jsonb, '{"kind":"agreement"}'::jsonb,
    '{"opensAt":"2026-01-01T00:00:00Z"}'::jsonb, '{"information":{"totalCents":1,"minimumCents":2}}'::jsonb,
    '{"information":{"supportSkipped":true,"support":{"en":"A","fr":"B"}}}'::jsonb,
    '{"information":{"description":{"en":"One language"}}}'::jsonb
  ] LOOP
    BEGIN
      PERFORM business.append_opportunity('fk-check', 'invalid', 1, listing || candidate);
      RAISE EXCEPTION 'Invalid opportunity fields accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  IF EXISTS (SELECT FROM business.opportunities WHERE agency_id='fk-check') THEN
    RAISE EXCEPTION 'Partial listing persisted after rollback';
  END IF;
  PERFORM business.append_opportunity('fk-check', 'valid', 1, listing);
  IF business.append_opportunity('fk-check', 'valid', 1, listing) THEN
    RAISE EXCEPTION 'Duplicate opportunity revision accepted';
  END IF;
  PERFORM business.append_opportunity('fk-check', 'valid', 2, jsonb_set(listing, '{information,funder,title,en}', '"Renamed"'));
  IF NOT EXISTS (
    SELECT FROM business.resolved_opportunities WHERE agency_id='fk-check' AND id='valid' AND revision=1
      AND context->'information'=listing->'information'
  ) THEN RAISE EXCEPTION 'Listing changed after rename or lost ordered answers'; END IF;
END;
$$;
RESET ROLE;
DO $$
BEGIN
  BEGIN
    UPDATE business.opportunities SET funding_agency_id='other' WHERE agency_id='fk-check';
    RAISE EXCEPTION 'Accepted mismatched funding agency reference';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    UPDATE business.opportunities SET funding_agency_id=NULL WHERE agency_id='fk-check';
    RAISE EXCEPTION 'Accepted partial funding agency key';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END;
$$;
ROLLBACK;

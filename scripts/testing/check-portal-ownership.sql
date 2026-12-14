DO $$
DECLARE
  relation regclass;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'business.funding_records', 'business.contexts', 'business.opportunities',
    'business.links', 'business.forms', 'business.other_form_categories', 'business.publications'
  ]::regclass[] LOOP
    IF NOT has_table_privilege('admin_portal_runtime', relation, 'INSERT')
       OR NOT has_table_privilege('admin_portal_runtime', relation, 'SELECT')
       OR has_table_privilege('admin_portal_runtime', relation, 'UPDATE, DELETE')
       OR has_table_privilege('portal_runtime', relation, 'SELECT, INSERT, UPDATE, DELETE') THEN
      RAISE EXCEPTION 'Invalid publication role grants for %', relation;
    END IF;
  END LOOP;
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
INSERT INTO business.links (agency_id, link_id, revision, context_id, organization_id, proponent_id, active)
VALUES ('pin-check', 'link', 1, 'agreement', 'pin-check', 'proponent', true);
INSERT INTO business.forms (agency_id, form_id, revision, definition)
VALUES ('pin-check', 'report', 1, '{"title":{"en":"Report","fr":"Rapport"}}');
DO $$
DECLARE
  base jsonb := '{"contextKind":"agreement","contextRevision":1,"link":{"id":"link","revision":1}}';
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
      AND payload #>> '{bundles,0,forms,0,definition,title,en}'='Report'
      AND payload #>> '{bundles,0,forms,1,definition,title,en}'='Claim'
  ) THEN RAISE EXCEPTION 'Publication did not resolve form pins in order'; END IF;
END;
$$;
ROLLBACK;

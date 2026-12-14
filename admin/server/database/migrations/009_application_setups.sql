BEGIN;

CREATE TABLE business.application_setups (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  opportunity_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  setup jsonb NOT NULL CHECK (setup @> jsonb_build_object('revision', revision)),
  command jsonb NOT NULL,
  PRIMARY KEY (agency_id, opportunity_id, revision)
);

SELECT audit.track_table('business.application_setups', 'agency_id',
  ARRAY['agency_id','opportunity_id','revision'], ARRAY['revision']);

COMMIT;

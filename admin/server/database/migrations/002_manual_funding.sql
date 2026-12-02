BEGIN;

CREATE TABLE business.manual_funding (
  agency_id text PRIMARY KEY REFERENCES public.admin_agency(id),
  revision integer NOT NULL CHECK (revision > 0),
  records jsonb NOT NULL CHECK (jsonb_typeof(records) = 'array')
);

COMMIT;

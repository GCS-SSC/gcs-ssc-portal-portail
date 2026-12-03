CREATE TABLE business.other_form_categories (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  id text NOT NULL,
  title jsonb NOT NULL,
  PRIMARY KEY (agency_id, id)
);
SELECT audit.track_table('business.other_form_categories', 'agency_id', ARRAY['agency_id', 'id'], ARRAY[]::text[]);

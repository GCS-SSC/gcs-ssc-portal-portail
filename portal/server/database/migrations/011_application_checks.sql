BEGIN;

ALTER TABLE business.drafts
  ADD COLUMN application_checks jsonb,
  ADD CHECK (application_checks IS NULL OR (
    subject = 'application' AND jsonb_typeof(application_checks->'eligible') = 'boolean'
  ) IS TRUE);

ALTER TABLE business.publications ADD UNIQUE (agency_id, organization_id, context_id, id);

CREATE TABLE business.application_starts (
  agency_id text NOT NULL,
  organization_id text NOT NULL,
  context_id text NOT NULL,
  draft_id text PRIMARY KEY DEFAULT nextval('public.record_id_seq')::text,
  publication_id text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (agency_id, organization_id, context_id, publication_id)
    REFERENCES business.publications (agency_id, organization_id, context_id, id)
);
CREATE INDEX application_start_scope ON business.application_starts (agency_id, context_id, organization_id, publication_id);
SELECT audit.track_table('business.application_starts', 'organization_id', ARRAY['draft_id'], ARRAY['publication_id']);
GRANT INSERT (agency_id, organization_id, context_id, publication_id), SELECT (draft_id) ON business.application_starts TO portal_runtime;

COMMIT;

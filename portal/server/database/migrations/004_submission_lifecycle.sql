ALTER TABLE business.drafts ADD COLUMN cancelled boolean NOT NULL DEFAULT false CHECK (NOT cancelled OR submitted_revision IS NULL);
ALTER TABLE business.submissions
  ADD COLUMN submission_state text NOT NULL DEFAULT 'submitted'
    CHECK (submission_state IN ('submitted', 'withdrawn', 'cancelled')),
  ADD COLUMN business_status jsonb CHECK (business_status IS NULL OR (
    jsonb_typeof(business_status)='object'
    AND jsonb_typeof(business_status->'label'->'en')='string'
    AND jsonb_typeof(business_status->'label'->'fr')='string'
    AND length(btrim(business_status->'label'->>'en')) BETWEEN 1 AND 120
    AND length(btrim(business_status->'label'->>'fr')) BETWEEN 1 AND 120
    AND business_status->>'colour' IN ('neutral', 'blue', 'green', 'amber', 'red')
    AND jsonb_typeof(business_status->'terminal')='boolean'
  ) IS TRUE);
GRANT UPDATE (business_status, submission_state) ON business.submissions TO portal_publisher;
DROP TABLE business.other_form_acceptances;

CREATE VIEW business.submission_lifecycle AS
SELECT s.id, s.submission_state AS "submissionState", s.business_status AS status,
  s.submission_state <> 'submitted' OR COALESCE((s.business_status->>'terminal')::boolean, false) AS terminal,
  EXISTS (
    SELECT 1 FROM (
      SELECT DISTINCT ON (f.payload->>'requestId') f.payload->>'action' AS action
      FROM business.follow_ups f
      WHERE f.submission_id=s.id AND f.revision=s.revision AND f.payload ? 'requestId'
      ORDER BY f.payload->>'requestId', f.sequence DESC
    ) requests WHERE action='information-requested'
  ) AS "requestsPending"
FROM business.submissions s;
GRANT SELECT ON business.submission_lifecycle TO portal_publisher;

DROP INDEX business.active_correction;
CREATE UNIQUE INDEX active_correction ON business.drafts (submission_id, correction_sequence)
  WHERE correction_sequence IS NOT NULL AND NOT cancelled;

DROP TRIGGER audit_row_change ON business.drafts;
DROP TRIGGER audit_row_change ON business.submissions;
SELECT audit.track_table('business.drafts', 'organization_id', ARRAY['id'], ARRAY['revision', 'cancelled']);
SELECT audit.track_table('business.submissions', 'organization_id', ARRAY['id'], ARRAY['revision', 'sequence', 'submission_state', 'business_status']);

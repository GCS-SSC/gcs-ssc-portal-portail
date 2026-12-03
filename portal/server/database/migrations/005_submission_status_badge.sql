ALTER TABLE business.submissions
  ADD COLUMN badge_revision integer NOT NULL DEFAULT 0 CHECK (badge_revision >= 0),
  ADD COLUMN badge_for_revision integer CHECK (badge_for_revision > 0 AND badge_for_revision <= revision),
  ADD COLUMN integration_badge jsonb CHECK (integration_badge IS NULL OR (
    badge_revision > 0 AND badge_for_revision IS NOT NULL AND connection_id IS NOT NULL
    AND native_id IS NOT NULL AND native_submission_id IS NOT NULL
    AND jsonb_typeof(integration_badge)='object'
    AND jsonb_typeof(integration_badge->'label'->'en')='string'
    AND jsonb_typeof(integration_badge->'label'->'fr')='string'
    AND length(btrim(integration_badge->'label'->>'en')) BETWEEN 1 AND 255
    AND length(btrim(integration_badge->'label'->>'fr')) BETWEEN 1 AND 255
    AND integration_badge->>'colour' IN ('neutral', 'blue', 'green', 'amber', 'red')
    AND jsonb_typeof(integration_badge->'terminal')='boolean'
  ) IS TRUE);

GRANT UPDATE (badge_revision, badge_for_revision, integration_badge) ON business.submissions TO portal_publisher;

DROP TRIGGER audit_row_change ON business.submissions;
SELECT audit.track_table('business.submissions', 'organization_id', ARRAY['id'],
  ARRAY['revision', 'sequence', 'submission_state', 'business_status', 'badge_revision', 'badge_for_revision', 'integration_badge']);

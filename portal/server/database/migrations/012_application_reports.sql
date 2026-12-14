BEGIN;

REVOKE SELECT ON business.application_starts FROM portal_publisher;

CREATE VIEW business.application_activity WITH (security_barrier=true) AS
WITH allocations AS (
  SELECT agency_id, context_id, count(*)::integer AS activations
  FROM business.application_starts GROUP BY agency_id, context_id
), originals AS (
  SELECT agency_id, context_id, organization_id, submission_id, cancelled
  FROM business.drafts WHERE subject='application' AND correction_sequence IS NULL
), activity AS (
  SELECT agency_id, context_id, count(*)::integer AS starts,
    count(*) FILTER (WHERE NOT cancelled AND submission_id IS NULL)::integer AS in_progress,
    count(*) FILTER (WHERE cancelled AND submission_id IS NULL)::integer AS cancelled
  FROM originals GROUP BY agency_id, context_id
), submitted AS (
  SELECT s.agency_id, s.context_id, count(*)::integer AS submitted,
    count(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM originals d WHERE d.submission_id=s.id AND d.agency_id=s.agency_id
        AND d.context_id=s.context_id AND d.organization_id=s.organization_id
    ))::integer AS historical_starts,
    count(*) FILTER (WHERE submission_state='withdrawn')::integer AS withdrawn,
    count(*) FILTER (WHERE submission_state='cancelled')::integer AS cancelled
  FROM business.submissions s WHERE subject='application' GROUP BY s.agency_id, s.context_id
)
SELECT o.agency_id, o.context_id, coalesce(i.activations,0) AS activations,
  coalesce(a.starts,0)+coalesce(s.historical_starts,0) AS starts, coalesce(a.in_progress,0) AS "inProgress",
  coalesce(s.submitted,0) AS submitted, coalesce(s.withdrawn,0) AS withdrawn,
  coalesce(a.cancelled,0)+coalesce(s.cancelled,0) AS cancelled
FROM (SELECT DISTINCT agency_id, id AS context_id FROM business.opportunities) o
LEFT JOIN allocations i USING (agency_id, context_id)
LEFT JOIN activity a USING (agency_id, context_id)
LEFT JOIN submitted s USING (agency_id, context_id);

GRANT SELECT ON business.application_activity TO portal_publisher;
COMMIT;

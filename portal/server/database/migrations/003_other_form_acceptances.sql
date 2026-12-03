CREATE TABLE business.other_form_acceptances (
  submission_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  actor_id text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id, revision),
  FOREIGN KEY (submission_id) REFERENCES business.submissions(id)
);
GRANT SELECT, INSERT ON business.other_form_acceptances TO portal_publisher;
SELECT audit.track_table('business.other_form_acceptances', NULL, ARRAY['submission_id', 'revision'], ARRAY['actor_id'], 'audit.submission_organization(jsonb)');

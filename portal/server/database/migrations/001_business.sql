BEGIN;
CREATE SCHEMA IF NOT EXISTS business;

CREATE TABLE business.publications (
  agency_id text NOT NULL,
  id text NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  organization_id text NOT NULL REFERENCES public.portal_organization(id),
  context_id text NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (agency_id, id),
  UNIQUE (agency_id, sequence)
);
CREATE VIEW business.organization_link_candidates AS SELECT id, name FROM public.portal_organization;

CREATE INDEX publication_scope ON business.publications
  (organization_id, context_id, sequence DESC);

CREATE TABLE business.drafts (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  organization_id text NOT NULL REFERENCES public.portal_organization(id),
  context_id text NOT NULL,
  subject text NOT NULL CHECK (subject IN ('agreement', 'claim', 'forecast', 'application')),
  publication_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  answers jsonb NOT NULL,
  review_token text,
  submission_id text,
  correction_sequence integer,
  submitted_revision integer,
  FOREIGN KEY (agency_id, publication_id) REFERENCES business.publications (agency_id, id)
);

CREATE TABLE business.submissions (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  organization_id text NOT NULL REFERENCES public.portal_organization(id),
  context_id text NOT NULL,
  subject text NOT NULL CHECK (subject IN ('agreement', 'claim', 'forecast', 'application')),
  connection_id text,
  link_id text NOT NULL,
  link_revision integer NOT NULL CHECK (link_revision > 0),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  sequence integer NOT NULL DEFAULT 0 CHECK (sequence >= 0),
  native_id text,
  native_submission_id text
);

ALTER TABLE business.drafts ADD FOREIGN KEY (submission_id) REFERENCES business.submissions(id);
CREATE UNIQUE INDEX active_correction ON business.drafts (submission_id, correction_sequence) WHERE correction_sequence IS NOT NULL;

CREATE TABLE business.export_counter (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  value bigint NOT NULL DEFAULT 0
);
INSERT INTO business.export_counter DEFAULT VALUES;

CREATE TABLE business.exports (
  sequence bigint PRIMARY KEY,
  submission_id text NOT NULL REFERENCES business.submissions (id),
  agency_id text NOT NULL,
  connection_id text,
  revision integer NOT NULL CHECK (revision > 0),
  kind text NOT NULL CHECK (kind IN ('submission', 'information-reply', 'return-pickup')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX export_scope ON business.exports (agency_id, connection_id, sequence);
CREATE UNIQUE INDEX submission_revision ON business.exports (submission_id, revision) WHERE kind = 'submission';

CREATE TABLE business.follow_ups (
  submission_id text NOT NULL REFERENCES business.submissions (id),
  sequence integer NOT NULL CHECK (sequence > 0),
  revision integer NOT NULL CHECK (revision > 0),
  actor_id text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id, sequence)
);

GRANT USAGE ON SCHEMA business TO portal_publisher;
GRANT SELECT ON business.organization_link_candidates TO portal_publisher;
GRANT SELECT, INSERT ON business.publications TO portal_publisher;
GRANT SELECT ON business.exports, business.submissions, business.follow_ups TO portal_publisher;
GRANT INSERT ON business.follow_ups TO portal_publisher;
GRANT UPDATE (sequence, native_id, native_submission_id) ON business.submissions TO portal_publisher;
COMMIT;

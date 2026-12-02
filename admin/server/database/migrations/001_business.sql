BEGIN;
CREATE SCHEMA IF NOT EXISTS business;

CREATE TABLE business.contexts (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  source_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  context_id text NOT NULL,
  context jsonb NOT NULL,
  PRIMARY KEY (agency_id, source_id, context_id, revision)
);

CREATE TABLE business.context_batches (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  connection_id text NOT NULL,
  batch_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL,
  PRIMARY KEY (agency_id, connection_id, batch_id),
  UNIQUE (agency_id, connection_id, revision),
  FOREIGN KEY (connection_id, agency_id) REFERENCES public.agency_integration_connection(id, agency_id)
);

CREATE TABLE business.links (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  link_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  context_id text NOT NULL,
  organization_id text NOT NULL,
  proponent_id text NOT NULL,
  connection_id text,
  active boolean NOT NULL,
  PRIMARY KEY (agency_id, link_id, revision),
  FOREIGN KEY (connection_id, agency_id) REFERENCES public.agency_integration_connection(id, agency_id)
);

CREATE TABLE business.forms (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  form_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  definition jsonb NOT NULL,
  PRIMARY KEY (agency_id, form_id, revision)
);

CREATE TABLE business.publications (
  sequence integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  publication_id text NOT NULL,
  request jsonb NOT NULL,
  payload jsonb NOT NULL,
  delivered_at timestamptz,
  UNIQUE (agency_id, publication_id)
);

CREATE TABLE business.receipts (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  connection_id text NOT NULL,
  submission_id text NOT NULL,
  export_sequence bigint NOT NULL,
  item_id text NOT NULL,
  outcome_stage text NOT NULL CHECK (outcome_stage IN ('staged', 'blocked', 'imported')),
  payload jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, connection_id, submission_id, export_sequence, item_id, outcome_stage)
);
COMMIT;

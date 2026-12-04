BEGIN;
CREATE TABLE business.context_snapshot_pages (
  agency_id text NOT NULL,
  connection_id text NOT NULL,
  batch_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  page_index integer NOT NULL,
  page_count integer NOT NULL CHECK (page_count BETWEEN 1 AND 256),
  contexts jsonb NOT NULL CHECK (jsonb_typeof(contexts) = 'array'),
  bytes integer NOT NULL CHECK (bytes BETWEEN 2 AND 4194304),
  PRIMARY KEY (agency_id, connection_id, page_index),
  FOREIGN KEY (connection_id, agency_id) REFERENCES public.agency_integration_connection(id, agency_id),
  CHECK (page_index >= 0 AND page_index < page_count)
);
COMMIT;

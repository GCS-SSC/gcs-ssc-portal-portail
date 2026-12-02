ALTER TABLE business.publications
  ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT (now() + interval '10 seconds'),
  ADD COLUMN terminal_error text;

CREATE INDEX publication_delivery_due
  ON business.publications (next_attempt_at, sequence)
  WHERE delivered_at IS NULL AND terminal_error IS NULL;

ALTER TABLE admin_agency ADD COLUMN acronym text;

UPDATE admin_agency
SET acronym = COALESCE(NULLIF(left(upper((
  SELECT string_agg(left(word, 1), '' ORDER BY position)
  FROM regexp_split_to_table(btrim(name_en), '[[:space:]]+') WITH ORDINALITY AS words(word, position)
  WHERE word <> ''
)), 24), ''), left(id, 24));

ALTER TABLE admin_agency
  ALTER COLUMN acronym SET NOT NULL,
  ADD CONSTRAINT admin_agency_acronym_length CHECK (acronym = btrim(acronym) AND char_length(acronym) BETWEEN 1 AND 24);

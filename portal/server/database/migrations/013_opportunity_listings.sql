BEGIN;

CREATE TABLE business.funding_agency_revisions (
  agency_id text NOT NULL CHECK (agency_id <> ''),
  revision bigint GENERATED ALWAYS AS IDENTITY,
  name_en text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 255),
  name_fr text NOT NULL CHECK (length(btrim(name_fr)) BETWEEN 1 AND 255),
  PRIMARY KEY (agency_id, revision),
  UNIQUE (agency_id, name_en, name_fr)
);

SELECT audit.track_table('business.funding_agency_revisions', 'agency_id', ARRAY['agency_id','revision'], ARRAY[]::text[]);

CREATE FUNCTION business.pin_funding_agency(agency text, english text, french text) RETURNS bigint
LANGUAGE plpgsql STRICT SET search_path = pg_catalog AS $$
DECLARE
  pin bigint;
BEGIN
  INSERT INTO business.funding_agency_revisions (agency_id, name_en, name_fr)
  VALUES (agency, english, french) ON CONFLICT (agency_id, name_en, name_fr) DO NOTHING;
  SELECT revision INTO STRICT pin FROM business.funding_agency_revisions
    WHERE agency_id=agency AND name_en=english AND name_fr=french;
  RETURN pin;
END
$$;
REVOKE ALL ON FUNCTION business.pin_funding_agency(text,text,text) FROM PUBLIC;

CREATE DOMAIN business.listing_amount AS integer CHECK (VALUE BETWEEN 0 AND 999999999);
CREATE DOMAIN business.listing_label AS text CHECK (length(btrim(VALUE)) BETWEEN 1 AND 255);
CREATE DOMAIN business.listing_prose AS text CHECK (length(btrim(VALUE)) BETWEEN 1 AND 5000);

DROP TRIGGER check_opportunity_streams ON business.opportunities;
DROP FUNCTION business.check_opportunity_streams();

ALTER TABLE business.opportunities
  ADD COLUMN title_en business.listing_label,
  ADD COLUMN title_fr business.listing_label,
  ADD COLUMN business_reference text CHECK (length(btrim(business_reference)) BETWEEN 1 AND 128),
  ADD COLUMN support_email text CHECK (length(btrim(support_email)) BETWEEN 1 AND 254),
  ADD COLUMN opens_at timestamptz,
  ADD COLUMN closes_at timestamptz,
  ADD COLUMN funding_agency_id text,
  ADD COLUMN funding_agency_revision bigint,
  ADD COLUMN total_cents business.listing_amount,
  ADD COLUMN minimum_cents business.listing_amount,
  ADD COLUMN maximum_cents business.listing_amount,
  ADD COLUMN support_skipped boolean,
  ADD COLUMN links_provided boolean,
  ADD COLUMN summary_en business.listing_label,
  ADD COLUMN summary_fr business.listing_label,
  ADD CHECK ((summary_en IS NULL) = (summary_fr IS NULL)),
  ADD COLUMN eligibility_en business.listing_prose,
  ADD COLUMN eligibility_fr business.listing_prose,
  ADD CHECK ((eligibility_en IS NULL) = (eligibility_fr IS NULL)),
  ADD COLUMN description_en business.listing_prose,
  ADD COLUMN description_fr business.listing_prose,
  ADD CHECK ((description_en IS NULL) = (description_fr IS NULL)),
  ADD COLUMN relevant_dates_en business.listing_prose,
  ADD COLUMN relevant_dates_fr business.listing_prose,
  ADD CHECK ((relevant_dates_en IS NULL) = (relevant_dates_fr IS NULL)),
  ADD COLUMN instructions_en business.listing_prose,
  ADD COLUMN instructions_fr business.listing_prose,
  ADD CHECK ((instructions_en IS NULL) = (instructions_fr IS NULL)),
  ADD COLUMN support_en business.listing_prose,
  ADD COLUMN support_fr business.listing_prose,
  ADD CHECK ((support_en IS NULL) = (support_fr IS NULL)),
  ADD CHECK (support_skipped IS NOT TRUE OR support_en IS NULL),
  ADD CHECK ((opens_at IS NULL) = (closes_at IS NULL) AND opens_at < closes_at),
  ADD CHECK (minimum_cents <= maximum_cents AND maximum_cents <= total_cents AND minimum_cents <= total_cents),
  ADD FOREIGN KEY (funding_agency_id, funding_agency_revision)
    REFERENCES business.funding_agency_revisions (agency_id, revision) MATCH FULL;

CREATE TABLE business.opportunity_streams (
  agency_id text NOT NULL,
  opportunity_id text NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  stream_id text NOT NULL,
  stream_revision integer NOT NULL,
  UNIQUE (agency_id, opportunity_id, revision, stream_id),
  FOREIGN KEY (agency_id, stream_id, stream_revision) REFERENCES business.funding_records,
  PRIMARY KEY (agency_id, opportunity_id, revision, position),
  FOREIGN KEY (agency_id, opportunity_id, revision) REFERENCES business.opportunities ON DELETE CASCADE
);

CREATE TABLE business.opportunity_proponents (
  agency_id text NOT NULL,
  opportunity_id text NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 250),
  proponent_id text NOT NULL CHECK (proponent_id <> ''),
  UNIQUE (agency_id, opportunity_id, revision, proponent_id),
  PRIMARY KEY (agency_id, opportunity_id, revision, position),
  FOREIGN KEY (agency_id, opportunity_id, revision) REFERENCES business.opportunities ON DELETE CASCADE
);

CREATE TABLE business.opportunity_options (
  agency_id text NOT NULL,
  opportunity_id text NOT NULL,
  revision integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('applicants', 'regions')),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 50),
  option_id text NOT NULL CHECK (option_id <> ''),
  title_en business.listing_label NOT NULL CHECK (length(title_en) <= 120),
  title_fr business.listing_label NOT NULL CHECK (length(title_fr) <= 120),
  UNIQUE (agency_id, opportunity_id, revision, kind, option_id),
  PRIMARY KEY (agency_id, opportunity_id, revision, kind, position),
  FOREIGN KEY (agency_id, opportunity_id, revision) REFERENCES business.opportunities ON DELETE CASCADE
);

CREATE TABLE business.opportunity_objectives (
  agency_id text NOT NULL,
  opportunity_id text NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 50),
  title_en business.listing_label NOT NULL,
  title_fr business.listing_label NOT NULL,
  PRIMARY KEY (agency_id, opportunity_id, revision, position),
  FOREIGN KEY (agency_id, opportunity_id, revision) REFERENCES business.opportunities ON DELETE CASCADE
);

CREATE TABLE business.opportunity_guidance_links (
  agency_id text NOT NULL,
  opportunity_id text NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 50),
  label_en business.listing_label NOT NULL,
  label_fr business.listing_label NOT NULL,
  url text NOT NULL CHECK (length(url) <= 2048 AND url ~* '^https?://'),
  PRIMARY KEY (agency_id, opportunity_id, revision, position),
  FOREIGN KEY (agency_id, opportunity_id, revision) REFERENCES business.opportunities ON DELETE CASCADE
);

CREATE FUNCTION business.insert_listing_items(owner_id text, item_id text, version integer, source jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  info jsonb := source->'information';
  stream_count integer;
BEGIN
  INSERT INTO business.opportunity_streams
  SELECT owner_id, item_id, version, position, pin->>'id', (pin->>'revision')::integer
  FROM jsonb_array_elements(source->'streams') WITH ORDINALITY AS s(pin, position)
  JOIN business.funding_records r ON r.agency_id=owner_id AND r.id=pin->>'id'
    AND r.revision=(pin->>'revision')::integer AND r.record->>'kind'='stream'
  WHERE NOT (pin ? 'title');
  GET DIAGNOSTICS stream_count = ROW_COUNT;
  IF stream_count = 0 OR stream_count <> jsonb_array_length(source->'streams') THEN
    RAISE EXCEPTION 'Invalid stream reference' USING ERRCODE = '23503';
  END IF;

  INSERT INTO business.opportunity_proponents
  SELECT owner_id, item_id, version, position, proponent
  FROM jsonb_array_elements_text(source->'proponentIds') WITH ORDINALITY AS p(proponent, position);

  INSERT INTO business.opportunity_options
  SELECT owner_id, item_id, version, kind, position, item->>'id', item #>> '{title,en}', item #>> '{title,fr}'
  FROM (VALUES ('regions'), ('applicants')) AS groups(kind)
  CROSS JOIN LATERAL jsonb_array_elements(info->kind) WITH ORDINALITY AS o(item, position);

  INSERT INTO business.opportunity_objectives
  SELECT owner_id, item_id, version, position, item->>'en', item->>'fr'
  FROM jsonb_array_elements(info->'objectives') WITH ORDINALITY AS o(item, position);

  INSERT INTO business.opportunity_guidance_links
  SELECT owner_id, item_id, version, position, item #>> '{label,en}', item #>> '{label,fr}', item->>'url'
  FROM jsonb_array_elements(info->'links') WITH ORDINALITY AS l(item, position);
END
$$;
REVOKE ALL ON FUNCTION business.insert_listing_items(text,text,integer,jsonb) FROM PUBLIC;

CREATE FUNCTION business.listing_values(source jsonb) RETURNS business.opportunities
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  item business.opportunities;
  info jsonb := source->'information';
BEGIN
  item.title_en := source #>> '{title,en}';
  item.title_fr := source #>> '{title,fr}';
  item.business_reference := source->>'businessReference';
  item.support_email := source->>'supportEmail';
  item.opens_at := (source->>'opensAt')::timestamptz;
  item.closes_at := (source->>'closesAt')::timestamptz;
  item.funding_agency_id := info #>> '{funder,id}';
  item.funding_agency_revision := business.pin_funding_agency(item.funding_agency_id,
    info #>> '{funder,title,en}', info #>> '{funder,title,fr}');
  item.total_cents := (info->>'totalCents')::integer;
  item.minimum_cents := (info->>'minimumCents')::integer;
  item.maximum_cents := (info->>'maximumCents')::integer;
  item.support_skipped := (info->>'supportSkipped')::boolean;
  item.links_provided := coalesce(info ? 'links', false);
  item.summary_en := info #>> '{summary,en}';
  item.summary_fr := info #>> '{summary,fr}';
  item.eligibility_en := info #>> '{eligibility,en}';
  item.eligibility_fr := info #>> '{eligibility,fr}';
  item.description_en := info #>> '{description,en}';
  item.description_fr := info #>> '{description,fr}';
  item.relevant_dates_en := info #>> '{relevantDates,en}';
  item.relevant_dates_fr := info #>> '{relevantDates,fr}';
  item.instructions_en := info #>> '{instructions,en}';
  item.instructions_fr := info #>> '{instructions,fr}';
  item.support_en := info #>> '{support,en}';
  item.support_fr := info #>> '{support,fr}';
  RETURN item;
END
$$;
REVOKE ALL ON FUNCTION business.listing_values(jsonb) FROM PUBLIC;

UPDATE business.opportunities o SET (
  title_en, title_fr, business_reference, support_email, opens_at, closes_at,
  funding_agency_id, funding_agency_revision, total_cents, minimum_cents, maximum_cents,
  support_skipped, links_provided, summary_en, summary_fr, eligibility_en, eligibility_fr,
  description_en, description_fr, relevant_dates_en, relevant_dates_fr, instructions_en, instructions_fr, support_en, support_fr
) = (
  SELECT title_en, title_fr, business_reference, support_email, opens_at, closes_at,
    funding_agency_id, funding_agency_revision, total_cents, minimum_cents, maximum_cents,
    support_skipped, links_provided, summary_en, summary_fr, eligibility_en, eligibility_fr,
    description_en, description_fr, relevant_dates_en, relevant_dates_fr, instructions_en, instructions_fr, support_en, support_fr
  FROM business.listing_values(o.context)
);
SELECT business.insert_listing_items(agency_id, id, revision, context) FROM business.opportunities;

CREATE FUNCTION business.listing_text(english text, french text) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT jsonb_build_object('en', english, 'fr', french)
$$;

CREATE FUNCTION business.listing_time(instant timestamptz) RETURNS text
LANGUAGE sql STABLE STRICT PARALLEL SAFE AS $$
  SELECT rtrim(rtrim(to_char(instant AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), '0'), '.') || 'Z'
$$;

CREATE OR REPLACE VIEW business.resolved_opportunities AS
SELECT o.agency_id, o.id, o.revision, jsonb_strip_nulls(jsonb_build_object(
  'kind', 'opportunity', 'title', business.listing_text(o.title_en, o.title_fr),
  'businessReference', o.business_reference, 'supportEmail', o.support_email,
  'opensAt', business.listing_time(o.opens_at), 'closesAt', business.listing_time(o.closes_at),
  'streams', (
    SELECT jsonb_agg(jsonb_build_object('id', s.stream_id, 'title', r.record->'title') ORDER BY s.position)
    FROM business.opportunity_streams s
    JOIN business.funding_records r ON (r.agency_id, r.id, r.revision) = (s.agency_id, s.stream_id, s.stream_revision)
    WHERE (s.agency_id, s.opportunity_id, s.revision) = (o.agency_id, o.id, o.revision)
  ),
  'proponentIds', coalesce((
    SELECT jsonb_agg(p.proponent_id ORDER BY p.position) FROM business.opportunity_proponents p
    WHERE (p.agency_id, p.opportunity_id, p.revision) = (o.agency_id, o.id, o.revision)
  ), '[]'::jsonb),
  'information', nullif(jsonb_strip_nulls(jsonb_build_object(
    'funder', CASE WHEN a.agency_id IS NOT NULL THEN jsonb_build_object(
      'id', a.agency_id, 'title', business.listing_text(a.name_en, a.name_fr)) END,
    'totalCents', o.total_cents, 'minimumCents', o.minimum_cents, 'maximumCents', o.maximum_cents,
    'supportSkipped', o.support_skipped,
    'summary', business.listing_text(o.summary_en, o.summary_fr),
    'eligibility', business.listing_text(o.eligibility_en, o.eligibility_fr),
    'description', business.listing_text(o.description_en, o.description_fr),
    'relevantDates', business.listing_text(o.relevant_dates_en, o.relevant_dates_fr),
    'instructions', business.listing_text(o.instructions_en, o.instructions_fr),
    'support', business.listing_text(o.support_en, o.support_fr),
    'applicants', choices.applicants, 'regions', choices.regions,
    'objectives', (
      SELECT jsonb_agg(business.listing_text(b.title_en, b.title_fr) ORDER BY b.position)
      FROM business.opportunity_objectives b
      WHERE (b.agency_id, b.opportunity_id, b.revision) = (o.agency_id, o.id, o.revision)
    ),
    'links', CASE WHEN o.links_provided THEN coalesce((
      SELECT jsonb_agg(jsonb_build_object('label', business.listing_text(l.label_en, l.label_fr), 'url', l.url) ORDER BY l.position)
      FROM business.opportunity_guidance_links l
      WHERE (l.agency_id, l.opportunity_id, l.revision) = (o.agency_id, o.id, o.revision)
    ), '[]'::jsonb) END
  )), '{}'::jsonb)
)) AS context
FROM business.opportunities o
LEFT JOIN business.funding_agency_revisions a
  ON a.agency_id=o.funding_agency_id AND a.revision=o.funding_agency_revision
CROSS JOIN LATERAL (
  SELECT jsonb_agg(choice ORDER BY position) FILTER (WHERE kind='applicants') AS applicants,
    jsonb_agg(choice ORDER BY position) FILTER (WHERE kind='regions') AS regions
  FROM (
    SELECT kind, position, jsonb_build_object('id', option_id, 'title', business.listing_text(title_en, title_fr)) AS choice
    FROM business.opportunity_options c
    WHERE (c.agency_id, c.opportunity_id, c.revision) = (o.agency_id, o.id, o.revision)
  ) items
) choices;

ALTER TABLE business.opportunities
  DROP COLUMN context,
  ALTER COLUMN title_en SET NOT NULL,
  ALTER COLUMN title_fr SET NOT NULL,
  ALTER COLUMN business_reference SET NOT NULL,
  ALTER COLUMN support_email SET NOT NULL,
  ALTER COLUMN links_provided SET NOT NULL;

CREATE FUNCTION business.append_opportunity(owner_id text, item_id text, version integer, source jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  item business.opportunities;
BEGIN
  IF source->>'kind' IS DISTINCT FROM 'opportunity' OR source->'information' ? 'funderId' THEN
    RAISE EXCEPTION 'Invalid listing source' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT FROM business.opportunities WHERE agency_id=owner_id AND id=item_id AND revision=version) THEN
    RETURN false;
  END IF;
  item := business.listing_values(source);
  item.agency_id := owner_id;
  item.id := item_id;
  item.revision := version;
  INSERT INTO business.opportunities SELECT item.* ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM business.insert_listing_items(owner_id, item_id, version, source);
  RETURN true;
END
$$;

REVOKE INSERT ON business.opportunities FROM portal_publisher;
REVOKE ALL ON FUNCTION business.append_opportunity(text,text,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business.append_opportunity(text,text,integer,jsonb) TO portal_publisher;

COMMIT;

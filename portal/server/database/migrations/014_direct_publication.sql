BEGIN;

ALTER VIEW business.organization_link_candidates RENAME TO publication_organizations;

CREATE OR REPLACE FUNCTION business.insert_listing_items(owner_id text, item_id text, version integer, source jsonb)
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

DROP TABLE business.opportunity_proponents;
UPDATE business.contexts SET context = context - 'proponentIds' WHERE context ? 'proponentIds';
ALTER TABLE business.contexts ADD CHECK (NOT (context ? 'proponentIds'));

ALTER TABLE business.submissions ADD COLUMN publication_id text;
UPDATE business.submissions s SET publication_id = e.payload->>'publicationId'
FROM business.submission_evidence e WHERE e.submission_id=s.id AND e.revision=1;
ALTER TABLE business.submissions
  ALTER COLUMN publication_id SET NOT NULL,
  ADD FOREIGN KEY (agency_id, organization_id, context_id, publication_id)
    REFERENCES business.publications (agency_id, organization_id, context_id, id),
  DROP COLUMN link_id,
  DROP COLUMN link_revision;

CREATE OR REPLACE VIEW business.resolved_publications AS
SELECT p.agency_id, p.id, p.sequence, p.organization_id, p.context_id, p.request, p.published_at,
  (p.payload - 'contextKind') || jsonb_build_object(
    'context', coalesce(o.context, a.context),
    'organizationId', p.organization_id, 'contextId', p.context_id,
    'bundles', coalesce((
      SELECT jsonb_agg(b.bundle || jsonb_build_object('forms', (
        SELECT jsonb_agg(
          f.pin || jsonb_build_object('definition', coalesce(f.pin->'definition', d.definition))
          ORDER BY f.position
        )
        FROM jsonb_array_elements(b.bundle->'forms') WITH ORDINALITY AS f(pin, position)
        LEFT JOIN business.forms d ON d.agency_id=p.agency_id AND d.form_id=f.pin->>'formId'
          AND d.revision=(f.pin->>'revision')::integer
      )) ORDER BY b.position)
      FROM jsonb_array_elements(p.payload->'bundles') WITH ORDINALITY AS b(bundle, position)
    ), '[]'::jsonb)
  ) AS payload
FROM business.publications p
LEFT JOIN business.resolved_opportunities o ON o.agency_id=p.agency_id AND o.id=p.context_id AND o.revision=p.opportunity_revision
LEFT JOIN business.resolved_contexts a ON a.agency_id=p.agency_id AND a.context_id=p.context_id AND a.revision=p.agreement_revision;

UPDATE business.publications p SET payload = p.payload || '{"retired":true}'::jsonb
FROM business.links l
WHERE l.agency_id=p.agency_id AND l.link_id=p.link_id AND l.revision=p.link_revision AND NOT l.active;
ALTER TABLE business.publications DROP COLUMN link_id, DROP COLUMN link_revision;
UPDATE business.publications
SET payload = payload - 'link',
    request = CASE WHEN request ? 'linkId' THEN (request - ARRAY['linkId','linkRevision']) ||
      jsonb_build_object('organizationId', organization_id, 'contextId', context_id) ELSE request END
WHERE payload ? 'link';
ALTER TABLE business.publications
  ADD CHECK (NOT (payload ?| ARRAY['link','contextId','organizationId'])),
  ADD CHECK (NOT (request ?| ARRAY['linkId','linkRevision']));

DROP TABLE business.links;
CREATE INDEX publication_recipients ON business.publications (agency_id, context_id, organization_id, sequence DESC);

COMMIT;

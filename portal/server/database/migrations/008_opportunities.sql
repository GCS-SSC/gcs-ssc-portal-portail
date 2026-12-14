BEGIN;
CREATE TABLE business.opportunities (
  agency_id text NOT NULL,
  id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  context jsonb NOT NULL,
  PRIMARY KEY (agency_id, id, revision),
  CHECK ((
    context->>'kind' = 'opportunity'
    AND jsonb_array_length(context->'streams') > 0
    AND jsonb_typeof(context->'proponentIds') = 'array'
    AND (
      NOT (context ?| ARRAY['opensAt','closesAt'])
      OR (context->>'opensAt')::timestamptz < (context->>'closesAt')::timestamptz
    )
  ) IS TRUE)
);
SELECT audit.track_table('business.opportunities', 'agency_id', ARRAY['agency_id','id','revision'], ARRAY['revision']);

CREATE FUNCTION business.check_opportunity_streams() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT FROM jsonb_array_elements(NEW.context->'streams') AS pin
    LEFT JOIN business.funding_records r
      ON r.agency_id=NEW.agency_id AND r.id=pin->>'id' AND r.revision=(pin->>'revision')::integer
      AND r.record->>'kind'='stream'
    WHERE r.id IS NULL OR pin ? 'title'
  ) THEN
    RAISE EXCEPTION 'Invalid stream reference' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER check_opportunity_streams BEFORE INSERT ON business.opportunities
FOR EACH ROW EXECUTE FUNCTION business.check_opportunity_streams();

CREATE VIEW business.resolved_opportunities AS
SELECT o.agency_id, o.id, o.revision, jsonb_set(o.context, '{streams}', (
  SELECT jsonb_agg(jsonb_build_object('id', r.id, 'title', r.record->'title') ORDER BY f.position)
  FROM jsonb_array_elements(o.context->'streams') WITH ORDINALITY AS f(pin, position)
  JOIN business.funding_records r
    ON r.agency_id=o.agency_id AND r.id=f.pin->>'id' AND r.revision=(f.pin->>'revision')::integer
)) AS context
FROM business.opportunities o;

CREATE FUNCTION business.pin_agreement(agency text, agreement text, source jsonb) RETURNS jsonb
LANGUAGE sql STABLE STRICT SET search_path = pg_catalog AS $$
  SELECT (source - ARRAY['title','streamTitle','program']) ||
    jsonb_build_object('agreementRevision', (
      SELECT max(revision) FROM business.funding_records
      WHERE agency_id=agency AND id=agreement AND record->>'kind'='agreement' AND record->>'parentId'=source->>'streamId'
    )) ||
    CASE WHEN source ? 'streamTitle' THEN jsonb_build_object('streamRevision', (
      SELECT max(revision) FROM business.funding_records
      WHERE agency_id=agency AND id=source->>'streamId' AND record->>'kind'='stream'
    )) ELSE '{}'::jsonb END ||
    CASE WHEN source ? 'program' THEN jsonb_build_object('program', jsonb_build_object(
      'id', source #>> '{program,id}', 'revision', (
        SELECT max(revision) FROM business.funding_records
        WHERE agency_id=agency AND id=source #>> '{program,id}' AND record->>'kind'='program'
      )
    )) ELSE '{}'::jsonb END
$$;
REVOKE ALL ON FUNCTION business.pin_agreement(text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business.pin_agreement(text,text,jsonb) TO portal_publisher;

ALTER TABLE business.contexts
  ADD COLUMN agreement_revision integer GENERATED ALWAYS AS ((context->>'agreementRevision')::integer) STORED NOT NULL,
  ADD COLUMN stream_id text GENERATED ALWAYS AS (context->>'streamId') STORED NOT NULL,
  ADD COLUMN stream_revision integer GENERATED ALWAYS AS ((context->>'streamRevision')::integer) STORED,
  ADD COLUMN program_id text GENERATED ALWAYS AS (context #>> '{program,id}') STORED,
  ADD COLUMN program_revision integer GENERATED ALWAYS AS ((context #>> '{program,revision}')::integer) STORED,
  ADD CHECK (NOT (context ?| ARRAY['title','streamTitle']) AND NOT (context->'program' ? 'title')),
  ADD CHECK (NOT (context ? 'program') OR (program_id IS NOT NULL AND program_revision IS NOT NULL)),
  ADD CHECK (NOT (context ? 'streamRevision') OR stream_revision IS NOT NULL),
  ADD FOREIGN KEY (agency_id, context_id, agreement_revision) REFERENCES business.funding_records,
  ADD FOREIGN KEY (agency_id, stream_id, stream_revision) REFERENCES business.funding_records,
  ADD FOREIGN KEY (agency_id, program_id, program_revision) REFERENCES business.funding_records;

CREATE VIEW business.resolved_contexts AS
SELECT c.agency_id, c.context_id, c.revision,
  (c.context - ARRAY['agreementRevision','streamRevision','program']) ||
  jsonb_build_object('title', a.record->'title') ||
  CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('streamTitle', s.record->'title') ELSE '{}'::jsonb END ||
  CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('program', jsonb_build_object('id', p.id, 'title', p.record->'title'))
    ELSE '{}'::jsonb END AS context
FROM business.contexts c
JOIN business.funding_records a ON a.agency_id=c.agency_id AND a.id=c.context_id AND a.revision=c.agreement_revision
LEFT JOIN business.funding_records s ON s.agency_id=c.agency_id AND s.id=c.stream_id AND s.revision=c.stream_revision
LEFT JOIN business.funding_records p ON p.agency_id=c.agency_id AND p.id=c.program_id AND p.revision=c.program_revision;

ALTER TABLE business.links
  ADD UNIQUE (agency_id, link_id, revision, organization_id, context_id);

ALTER TABLE business.publications
  ADD COLUMN opportunity_revision integer GENERATED ALWAYS AS (
    CASE WHEN payload->>'contextKind'='opportunity' THEN (payload->>'contextRevision')::integer END
  ) STORED,
  ADD COLUMN agreement_revision integer GENERATED ALWAYS AS (
    CASE WHEN payload->>'contextKind'='agreement' THEN (payload->>'contextRevision')::integer END
  ) STORED,
  ADD COLUMN link_id text GENERATED ALWAYS AS (payload #>> '{link,id}') STORED NOT NULL,
  ADD COLUMN link_revision integer GENERATED ALWAYS AS ((payload #>> '{link,revision}')::integer) STORED NOT NULL,
  ADD CHECK (num_nonnulls(opportunity_revision, agreement_revision) = 1 AND NOT (payload ? 'context')),
  ADD FOREIGN KEY (agency_id, context_id, opportunity_revision)
    REFERENCES business.opportunities (agency_id, id, revision),
  ADD FOREIGN KEY (agency_id, context_id, agreement_revision)
    REFERENCES business.contexts (agency_id, context_id, revision),
  ADD FOREIGN KEY (agency_id, link_id, link_revision, organization_id, context_id)
    REFERENCES business.links (agency_id, link_id, revision, organization_id, context_id);

CREATE FUNCTION business.check_publication_forms() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT FROM jsonb_array_elements(NEW.payload->'bundles') AS bundle
    CROSS JOIN LATERAL jsonb_array_elements(bundle->'forms') AS pin
    LEFT JOIN business.forms d ON d.agency_id=NEW.agency_id
      AND d.form_id=pin->>'formId' AND d.revision=(pin->>'revision')::integer
    WHERE CASE WHEN pin ? 'definition' THEN (
      bundle->>'subject' IN ('claim','forecast')
      AND pin->>'formId'='agreement-' || (bundle->>'subject')
      AND NEW.payload->>'contextKind'='agreement'
      AND pin->>'revision'=NEW.payload->>'contextRevision'
      AND jsonb_typeof(pin->'definition')='object'
    ) IS NOT TRUE ELSE d.form_id IS NULL END
  ) THEN
    RAISE EXCEPTION 'Invalid publication form reference' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER check_publication_forms BEFORE INSERT ON business.publications
FOR EACH ROW EXECUTE FUNCTION business.check_publication_forms();

CREATE VIEW business.resolved_publications AS
SELECT p.agency_id, p.id, p.sequence, p.organization_id, p.context_id, p.request, p.published_at,
  (p.payload - ARRAY['contextKind','retired']) || jsonb_build_object(
    'context', coalesce(o.context, a.context),
    'link', jsonb_build_object(
      'id', l.link_id, 'revision', l.revision, 'organizationId', l.organization_id,
      'contextId', l.context_id, 'proponentId', l.proponent_id, 'active', l.active AND NOT (p.payload @> '{"retired":true}')
    ),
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
JOIN business.links l ON l.agency_id=p.agency_id AND l.link_id=p.link_id AND l.revision=p.link_revision
LEFT JOIN business.resolved_opportunities o ON o.agency_id=p.agency_id AND o.id=p.context_id AND o.revision=p.opportunity_revision
LEFT JOIN business.resolved_contexts a ON a.agency_id=p.agency_id AND a.context_id=p.context_id AND a.revision=p.agreement_revision;

GRANT SELECT, INSERT ON business.opportunities TO portal_publisher;
GRANT SELECT ON business.resolved_opportunities, business.resolved_contexts, business.resolved_publications TO portal_publisher;
COMMIT;

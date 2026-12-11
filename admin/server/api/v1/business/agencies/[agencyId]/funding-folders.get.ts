import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../auth/access'
import { getAuthDb } from '../../../../../auth/runtime'
import { fundingFolderFilters, latestFundingContexts, separateFundingContexts } from '../../../../../domain/funding-browse'
import { fail, param } from '../../../../../domain/http'

export default defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const parsed = fundingFolderFilters.safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Invalid funding folder filters')
  const { group, q, page } = parsed.data
  const recordReference = readRouteId('record', q)
  const programReferences = [recordReference, readRouteId('program', q)].filter(Boolean)
  const streamReferences = [recordReference, readRouteId('stream', q)].filter(Boolean)
  const { rows } = await getAuthDb().query(
    `WITH latest AS (${latestFundingContexts}), catalogue AS (${separateFundingContexts}),
    manual AS (
      SELECT item->>'id' AS id, item->>'parentId' AS parent, item->>'kind' AS kind, item->'title' AS title
      FROM business.manual_funding m CROSS JOIN LATERAL jsonb_array_elements(m.records) item
      WHERE m.agency_id=$1 AND $2::text IS NULL AND item->>'kind' IN ('program','stream')
    ), imported AS (
      SELECT "programGroup", context->>'streamId' AS id,
        (array_agg(context->'streamTitle' ORDER BY (context->'streamTitle')::text)
          FILTER (WHERE context->'streamTitle' IS NOT NULL))[1] AS title,
        (array_agg(context->'program'->'title' ORDER BY (context->'program'->'title')::text)
          FILTER (WHERE context->'program'->'title' IS NOT NULL))[1] AS program
      FROM catalogue
      WHERE $2::text IS NULL OR "programGroup"=$2
      GROUP BY "programGroup", context->>'streamId'
    ), programs AS (
      SELECT id, title, false AS imported FROM manual WHERE kind='program'
      UNION ALL
      SELECT CASE WHEN "programGroup"='unassigned' THEN '-' ELSE substr("programGroup", 9) END,
        (array_agg(program ORDER BY program::text) FILTER (WHERE program IS NOT NULL))[1], true
      FROM imported GROUP BY "programGroup"
    ), streams AS (
      SELECT parent AS program, id, title, false AS imported FROM manual WHERE kind='stream'
      UNION ALL
      SELECT CASE WHEN "programGroup"='unassigned' THEN '-' ELSE substr("programGroup", 9) END, id, title, true
      FROM imported
    ), matches AS (
      SELECT *, $3='' OR id=ANY($5::text[])
        OR strpos(lower(concat_ws(' ', id, title->>'en', title->>'fr')), lower($3)) > 0 AS matched
      FROM programs
    ), stream_matches AS (
      SELECT *, id=ANY($6::text[])
        OR strpos(lower(concat_ws(' ', id, title->>'en', title->>'fr')), lower($3)) > 0 AS matched
      FROM streams
    ), page AS (
      SELECT p.* FROM matches p WHERE p.matched OR EXISTS (
        SELECT 1 FROM stream_matches s WHERE s.imported=p.imported AND s.program=p.id AND s.matched
      )
      ORDER BY lower(COALESCE(title->>'en', id)), id, imported LIMIT 26 OFFSET $4
    )
    SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'title', p.title, 'imported', p.imported, 'streams',
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title)
        ORDER BY lower(COALESCE(s.title->>'en', s.id)), s.id)
        FROM stream_matches s WHERE s.imported=p.imported AND s.program=p.id AND (p.matched OR s.matched)), '[]'::jsonb)
      ) ORDER BY lower(COALESCE(p.title->>'en', p.id)), p.id, p.imported) FROM page p), '[]'::jsonb) AS items,
      (SELECT title FROM programs WHERE $2::text IS NOT NULL) AS "programTitle"`,
    [agencyId, group ?? null, q, (page - 1) * 25, programReferences, streamReferences],
  )
  const [{ items, programTitle }] = rows
  return { items: items.slice(0, 25), hasMore: items.length > 25, programTitle }
})

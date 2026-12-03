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
  const program = !group ? readRouteId('program', q) : ''
  const decoded = program ? 'program-' + program : readRouteId(group ? 'stream' : 'record', q)
  const { rows } = await getAuthDb().query(
    `WITH latest AS (${latestFundingContexts}), catalogue AS (${separateFundingContexts}),
    folders AS (
      SELECT CASE WHEN $2::text IS NULL THEN "programGroup" ELSE context->>'streamId' END AS id,
        CASE WHEN $2::text IS NULL THEN context->'program'->'title' ELSE context->'streamTitle' END AS title
      FROM catalogue
      WHERE $2::text IS NULL OR "programGroup"=$2
    ), grouped AS (
      SELECT id, (array_agg(title ORDER BY title::text) FILTER (WHERE title IS NOT NULL))[1] AS title
      FROM folders GROUP BY id
    ), choices AS (
      SELECT id, title, NULL::jsonb AS description, 'group' AS kind FROM grouped
      UNION ALL
      SELECT item->>'id', item->'title', item->'description', 'record'
      FROM business.manual_funding m CROSS JOIN LATERAL jsonb_array_elements(m.records) item
      WHERE m.agency_id=$1 AND $2::text IS NULL AND item->>'kind'='program'
    ), page AS (
      SELECT id, title, description, kind FROM choices
        WHERE $3='' OR id=$5 OR strpos(lower(concat_ws(' ', id, title->>'en', title->>'fr')), lower($3)) > 0
        ORDER BY lower(COALESCE(title->>'en', id)), id, kind LIMIT 26 OFFSET $4
    )
    SELECT COALESCE((SELECT jsonb_agg(to_jsonb(page) ORDER BY lower(COALESCE(title->>'en', id)), id, kind) FROM page), '[]'::jsonb) AS items,
      (SELECT context->'program'->'title' FROM catalogue WHERE "programGroup"=$2
        AND context->'program'->'title' IS NOT NULL ORDER BY (context->'program'->'title')::text LIMIT 1) AS "programTitle"`,
    [agencyId, group ?? null, q, (page - 1) * 25, decoded || null],
  )
  const [{ items, programTitle }] = rows
  return { items: items.slice(0, 25), hasMore: items.length > 25, programTitle }
})

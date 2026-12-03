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
    )
    SELECT id, title FROM grouped
      WHERE $3='' OR strpos(lower(concat_ws(' ', id, title->>'en', title->>'fr')), lower($3)) > 0
      ORDER BY lower(COALESCE(title->>'en', id)), id LIMIT 26 OFFSET $4`,
    [agencyId, group ?? null, q, (page - 1) * 25],
  )
  return { items: rows.slice(0, 25), hasMore: rows.length > 25 }
})

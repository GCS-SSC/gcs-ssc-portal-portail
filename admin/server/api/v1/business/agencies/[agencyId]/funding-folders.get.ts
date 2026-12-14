import { readRouteId } from 'portal-portail-record-ids'
import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../auth/access'
import { portalPublisher } from '../../../../../database/portal'
import { fundingFolderFilters } from '../../../../../domain/funding-browse'
import { fail, param } from '../../../../../domain/http'

export default defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const parsed = fundingFolderFilters.safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Invalid funding folder filters')
  const { q, page } = parsed.data
  const recordReference = readRouteId('record', q)
  const programReferences = [recordReference, readRouteId('program', q)].filter(Boolean)
  const streamReferences = [recordReference, readRouteId('stream', q)].filter(Boolean)
  const { rows } = await portalPublisher().query(
    `WITH manual AS (
      SELECT DISTINCT ON (id) id, record->>'parentId' AS parent, record->>'kind' AS kind, record->'title' AS title
      FROM business.funding_records WHERE agency_id=$1 AND record->>'kind' IN ('program','stream')
      ORDER BY id, revision DESC
    ), programs AS (
      SELECT id, title FROM manual WHERE kind='program'
    ), streams AS (
      SELECT parent AS program, id, title FROM manual WHERE kind='stream'
    ), matches AS (
      SELECT *, $2='' OR id=ANY($4::text[])
        OR strpos(lower(concat_ws(' ', id, title->>'en', title->>'fr')), lower($2)) > 0 AS matched
      FROM programs
    ), stream_matches AS (
      SELECT *, id=ANY($5::text[])
        OR strpos(lower(concat_ws(' ', id, title->>'en', title->>'fr')), lower($2)) > 0 AS matched
      FROM streams
    ), page AS (
      SELECT p.* FROM matches p WHERE p.matched OR EXISTS (
        SELECT 1 FROM stream_matches s WHERE s.program=p.id AND s.matched
      )
      ORDER BY lower(COALESCE(title->>'en', id)), id LIMIT 26 OFFSET $3
    )
    SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'title', p.title, 'streams',
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title)
        ORDER BY lower(COALESCE(s.title->>'en', s.id)), s.id)
        FROM stream_matches s WHERE s.program=p.id AND (p.matched OR s.matched)), '[]'::jsonb)
      ) ORDER BY lower(COALESCE(p.title->>'en', p.id)), p.id) FROM page p), '[]'::jsonb) AS items`,
    [agencyId, q, (page - 1) * 25, programReferences, streamReferences],
  )
  const [{ items }] = rows
  return { items: items.slice(0, 25), hasMore: items.length > 25 }
})

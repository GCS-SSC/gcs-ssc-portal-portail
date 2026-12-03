import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { z } from 'zod'
import { requireAdminAccess } from '../../../../../auth/access'
import { getAuthDb } from '../../../../../auth/runtime'
import { portalPublisher } from '../../../../../database/portal'
import { fail, id, param } from '../../../../../domain/http'

const lookup = z.object({
  context: id,
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
})

export default defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const parsed = lookup.safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Invalid organization search')
  const { q, page, context } = parsed.data
  const linked = await getAuthDb().query<{ organization_id: string }>(
    'SELECT DISTINCT organization_id FROM business.links WHERE agency_id=$1 AND context_id=$2', [agencyId, context],
  )
  const { rows } = await portalPublisher().query(
    `SELECT id, name FROM business.organization_link_candidates
     WHERE ($1 = '' OR strpos(lower(name || ' ' || id), lower($1)) > 0) AND NOT (id = ANY($3::text[]))
     ORDER BY lower(name), id LIMIT 26 OFFSET $2`, [q, (page - 1) * 25, linked.rows.map(item => item.organization_id)],
  )
  return { items: rows.slice(0, 25), hasMore: rows.length > 25 }
})

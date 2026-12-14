import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { sql } from 'kysely'
import { z } from 'zod'
import { requireAdminAccess } from '../../../../../auth/access'
import { portalPublicationReader } from '../../../../../database/portal'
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
  const { rows } = await sql<{ id: string; name: string }>`
    SELECT id, name FROM business.organization_link_candidates AS candidate
    WHERE (${q} = '' OR strpos(lower(name || ' ' || id), lower(${q})) > 0)
      AND NOT EXISTS (
        SELECT 1 FROM business.links
        WHERE agency_id=${agencyId} AND context_id=${context} AND organization_id=candidate.id
      )
    ORDER BY lower(name), id LIMIT 26 OFFSET ${(page - 1) * 25}`.execute(portalPublicationReader())
  return { items: rows.slice(0, 25), hasMore: rows.length > 25 }
})

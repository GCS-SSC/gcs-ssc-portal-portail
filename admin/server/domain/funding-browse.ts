import { z } from 'zod'
import { sql } from 'kysely'
import type { QueryExecutorProvider } from 'kysely'
import type { Context } from './publication'

export const fundingFolderFilters = z.strictObject({
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
})

export const latestFundingContexts = `
  SELECT DISTINCT ON (context_id) context_id AS "contextId", revision, context
  FROM business.resolved_contexts WHERE agency_id=$1 AND context->>'kind'='agreement' ORDER BY context_id, revision DESC`

type ContextSearch = {
  agencyId: string
  q: string
  page: number
  kind?: 'agreement' | 'opportunity'
  selectedId?: string
  browse?: 'none'
}
type ContextMatch = { contextId: string; revision: number; context: Context; selected: boolean; sortTitle: string }

const pageSize = 25
export async function fundingContextPage(db: QueryExecutorProvider, search: ContextSearch) {
  const { agencyId, q, selectedId, kind, page, browse } = search
  const { rows } = await sql<ContextMatch>`
    WITH latest AS (
      (SELECT DISTINCT ON (context_id) context_id AS "contextId", revision, context
       FROM business.resolved_contexts WHERE agency_id=${agencyId} AND context->>'kind'='agreement'
       ORDER BY context_id, revision DESC)
      UNION ALL
      (SELECT DISTINCT ON (id) id AS "contextId", revision, context
       FROM business.resolved_opportunities WHERE agency_id=${agencyId} ORDER BY id, revision DESC)
    ), scheduled AS (
      SELECT *, lower(context->'title'->>'en') AS "sortTitle"
      FROM latest WHERE context->>'opensAt' IS NOT NULL AND context->>'closesAt' IS NOT NULL
    ), matches AS (
      SELECT *, false AS selected FROM scheduled
      WHERE ${browse !== 'none'} AND (${kind ?? null}::text IS NULL OR context->>'kind'=${kind ?? null})
        AND (${q} = '' OR strpos(lower(concat_ws(' ', context->'title'->>'en', context->'title'->>'fr',
          "contextId", context->>'streamId')), lower(${q})) > 0
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(context->'streams') stream
            WHERE strpos(lower(stream->>'id'), lower(${q})) > 0
          ))
      ORDER BY "sortTitle", "contextId" LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}
    )
    SELECT * FROM matches
    UNION ALL
    SELECT *, true AS selected FROM scheduled WHERE "contextId"=${selectedId ?? null}
    ORDER BY selected, "sortTitle", "contextId"
  `.execute(db)
  const matches = rows.filter(row => !row.selected)
  const entry = ({ contextId, revision, context }: ContextMatch) => ({ contextId, revision, context })
  const selected = rows.find(row => row.selected)
  return {
    contexts: matches.slice(0, pageSize).map(entry),
    hasMoreContexts: matches.length > pageSize,
    selectedContext: selected ? entry(selected) : null,
  }
}

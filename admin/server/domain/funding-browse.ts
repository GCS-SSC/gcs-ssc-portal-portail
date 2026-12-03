import { z } from 'zod'
import { id } from './http'

export const fundingGroup = z.string().regex(/^(?:unassigned|program-[a-zA-Z0-9][a-zA-Z0-9_-]{0,127})$/)
export const fundingFolderFilters = z.object({
  group: fundingGroup.optional(),
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
})

export const latestFundingContexts = `
  SELECT DISTINCT ON (c.source_id,c.context_id) c.context_id AS "contextId", c.revision,
    CASE WHEN c.source_id <> 'manual' THEN substr(c.source_id, 5) END AS "connectionId", c.context
  FROM business.contexts c WHERE agency_id=$1 AND
    (c.source_id='manual' OR c.revision=(SELECT MAX(b.revision) FROM business.context_batches b
      WHERE b.agency_id=c.agency_id AND b.connection_id=substr(c.source_id,5)))
  ORDER BY c.source_id,c.context_id,c.revision DESC`

export const separateFundingContexts = `
  WITH manual_records AS MATERIALIZED (
    SELECT item->>'id' AS id, item->>'parentId' AS parent, item->>'kind' AS kind
    FROM business.manual_funding m CROSS JOIN LATERAL jsonb_array_elements(m.records) item
    WHERE m.agency_id=$1 AND item->>'kind' IN ('agreement', 'opportunity')
  )
  SELECT latest.*, COALESCE('program-' || (context->'program'->>'id'), 'unassigned') AS "programGroup"
  FROM latest
  WHERE "connectionId" IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM manual_records item WHERE item.id=latest."contextId"
      AND item.parent=latest.context->>'streamId' AND item.kind=latest.context->>'kind'
  )`

export const fundingStream = id

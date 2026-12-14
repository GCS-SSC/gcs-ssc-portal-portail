import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { H3Event } from 'h3'
import { sql } from 'kysely'
import { opportunityOptionKey } from '../../app/domain/agencyFunding'
import { sharedOpportunity, sharedOpportunities, sharedOpportunityWrite } from '../../app/domain/production'
import { agencyTransaction, portalPublicationReader } from '../database/portal'
import { body, fail } from './http'

export async function readSharedOpportunities(agencyId: string) {
  const { rows } = await sql<unknown>`
    SELECT DISTINCT ON (id) id, revision, context
    FROM business.resolved_opportunities WHERE agency_id=${agencyId}
    ORDER BY id, revision DESC`.execute(portalPublicationReader())
  return sharedOpportunities.parse(rows)
}

export async function saveSharedOpportunity(event: H3Event, agencyId: string) {
  const input = await body(event, sharedOpportunityWrite)
  const { information, id, expectedRevision } = input
  const options = [...information?.applicants ?? [], ...information?.regions ?? []]
  if (information?.funder) options.push(information.funder)
  for (const option of options) {
    const key = createHash('sha256').update(opportunityOptionKey(option.title)).digest('hex').slice(0, 32)
    if (key !== option.id) fail(400, 'Opportunity option does not match its label')
  }
  return agencyTransaction(event, agencyId, async portal => {
    const { rows } = await portal.query<{ id: string; revision: number; kind: string }>(`
      SELECT DISTINCT ON (id) id, revision, record->>'kind' AS kind
      FROM business.funding_records
      WHERE agency_id=$1 AND id=ANY($2::text[]) ORDER BY id, revision DESC`, [agencyId, [id, ...input.streamIds]])
    const records = new Map(rows.map(item => [item.id, item]))
    if (records.has(id)) fail(409, 'Record ID already in use')
    const streams = input.streamIds.map(streamId => {
      const stream = records.get(streamId)
      if (stream?.kind !== 'stream') fail(400, 'Unknown agency stream')
      return { id: stream.id, revision: stream.revision }
    })
    const latest = await portal.query(`
      SELECT id, revision, context FROM business.resolved_opportunities
      WHERE agency_id=$1 AND id=$2 ORDER BY revision DESC LIMIT 1`, [agencyId, id])
    const current = latest.rows.length ? sharedOpportunity.parse(latest.rows[0]) : undefined
    if (current?.context.opensAt && !input.window) fail(409, 'Configured opportunities require opening and closing times')
    const { summary, objectives, support } = current?.context.information ?? {}
    const details = {
      ...information,
      ...(summary && { summary }),
      ...(objectives && { objectives }),
      ...(support && { support }),
    }
    const context = {
      kind: 'opportunity', title: input.title, streams,
      proponentIds: current?.context.proponentIds ?? [],
      ...input.window,
      ...(Object.keys(details).length && { information: details }),
    }
    if (current && current.revision === expectedRevision + 1) {
      const retry = { ...context, streams: streams.map(stream => stream.id) }
      const stored = { ...current.context, streams: current.context.streams.map(stream => stream.id) }
      if (isDeepStrictEqual(stored, retry)) return current
    }
    if ((current?.revision ?? 0) !== expectedRevision || expectedRevision === 2147483647) fail(409, 'Opportunity revision changed')
    const saved = await portal.query(`
      INSERT INTO business.opportunities (agency_id, id, revision, context)
      VALUES ($1, $2, $3, $4::jsonb)
      ON CONFLICT DO NOTHING`, [agencyId, id, expectedRevision + 1, JSON.stringify(context)])
    if (!saved.rowCount) fail(409, 'Opportunity revision changed')
    const result = await portal.query(`
      SELECT id, revision, context FROM business.resolved_opportunities
      WHERE agency_id=$1 AND id=$2 AND revision=$3`, [agencyId, id, expectedRevision + 1])
    return sharedOpportunity.parse(result.rows[0])
  })
}

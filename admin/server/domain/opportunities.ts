import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { readApiError } from 'gcs-common-api-errors'
import type { OpportunityInformation } from '../../../shared/opportunitySetup'
import { sql } from 'kysely'
import { opportunityOptionKey } from '../../app/domain/agencyFunding'
import { sharedOpportunity, sharedOpportunities, sharedOpportunityWrite } from '../../app/domain/production'
import { agencyTransaction, portalPublicationReader } from '../database/portal'
import { requireAdminAccess } from '../auth/access'
import { auditAdminAccess } from '../auth/accounts'
import { getAuthRuntime } from '../auth/runtime'
import { body, fail } from './http'

export async function readSharedOpportunities(agencyId: string) {
  const { rows } = await sql<unknown>`
    SELECT DISTINCT ON (id) id, revision, context
    FROM business.resolved_opportunities WHERE agency_id=${agencyId}
    ORDER BY id, revision DESC`.execute(portalPublicationReader())
  const opportunities = sharedOpportunities.parse(rows)
  if (!opportunities.length) return opportunities
  const edits = await sql<{ id: string; name: string; occurred_at: Date }>`
    SELECT DISTINCT ON (a.target_id) a.target_id AS id, u.name, a.occurred_at
    FROM admin_access_audit a JOIN "user" u ON u.id=a.actor_id
    WHERE a.agency_id=${agencyId} AND a.action='opportunity.save'
    ORDER BY a.target_id, a.id DESC`.execute(getAuthRuntime().identityDb)
  const latest = new Map(edits.rows.map(edit => [edit.id, edit]))
  return opportunities.map(item => {
    const edit = latest.get(item.id)
    return edit ? { ...item, updatedBy: edit.name, updatedAt: edit.occurred_at.toISOString() } : item
  })
}

async function fundingAgency(event: H3Event, admin: PoolClient, agencyId: string, previous: OpportunityInformation['funder']) {
  try {
    await requireAdminAccess(event, { action: 'read', agencyId }, admin)
  } catch (error) {
    if (previous?.id === agencyId && readApiError(error).status === 403) return previous
    throw error
  }
  const query = getAuthRuntime().identityDb.selectFrom('admin_agency')
    .select(['name_en as en', 'name_fr as fr']).where('id', '=', agencyId).forShare().compile()
  const { rows } = await admin.query<{ en: string; fr: string }>(query.sql, [...query.parameters])
  if (!rows[0]) fail(404, 'Agency not found')
  return { id: agencyId, title: rows[0] }
}

export async function saveSharedOpportunity(event: H3Event, agencyId: string) {
  const input = await body(event, sharedOpportunityWrite)
  const { id, expectedRevision } = input
  const { funderId, ...details } = input.information ?? {}
  const options = [...details.applicants ?? [], ...details.regions ?? []]
  for (const option of options) {
    const key = createHash('sha256').update(opportunityOptionKey(option.title)).digest('hex').slice(0, 32)
    if (key !== option.id) fail(400, 'Opportunity option does not match its label')
  }
  return agencyTransaction(event, agencyId, async (portal, admin, actor) => {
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
    const context = {
      kind: 'opportunity', title: input.title, streams,
      businessReference: input.businessReference, supportEmail: input.supportEmail,
      ...input.window,
    }
    if (current && current.revision === expectedRevision + 1) {
      const { funder, ...prior } = current.context.information ?? {}
      const retry = { ...context, streams: input.streamIds, information: details }
      const stored = { ...current.context, streams: current.context.streams.map(stream => stream.id), information: prior }
      if (funder?.id === funderId && isDeepStrictEqual(stored, retry)) return current
    }
    if ((current?.revision ?? 0) !== expectedRevision || expectedRevision === 2147483647) fail(409, 'Opportunity revision changed')
    const referenceQuery = sql`
      SELECT 1 FROM (
        SELECT DISTINCT ON (id) business_reference AS reference
        FROM business.opportunities WHERE agency_id=${agencyId} AND id<>${id} ORDER BY id, revision DESC
      ) latest WHERE lower(btrim(reference))=lower(${input.businessReference}) LIMIT 1`.compile(portalPublicationReader())
    const duplicate = await portal.query(referenceQuery.sql, [...referenceQuery.parameters])
    if (duplicate.rowCount) fail(409, 'Business reference already in use')
    const funder = funderId ? await fundingAgency(event, admin, funderId, current?.context.information?.funder) : undefined
    const listing = { ...context, information: { ...details, funder } }
    const append = sql`SELECT business.append_opportunity(
      ${agencyId}, ${id}, ${expectedRevision + 1}, ${JSON.stringify(listing)}::jsonb
    ) AS saved`.compile(portalPublicationReader())
    const saved = await portal.query<{ saved: boolean }>(append.sql, [...append.parameters])
    if (!saved.rows[0]?.saved) fail(409, 'Opportunity revision changed')
    await auditAdminAccess(admin, { actorId: actor.userId, action: 'opportunity.save', targetId: id, agencyId })
    const result = await portal.query(`
      SELECT id, revision, context FROM business.resolved_opportunities
      WHERE agency_id=$1 AND id=$2 AND revision=$3`, [agencyId, id, expectedRevision + 1])
    return sharedOpportunity.parse(result.rows[0])
  })
}

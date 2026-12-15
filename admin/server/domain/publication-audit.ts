import { sql } from 'kysely'
import type { Pool, PoolClient } from 'pg'
import { getAuthRuntime } from '../auth/runtime'
import { changeHistory } from '../database/change-history'
import { fail } from './http'
import { publicationOrigin } from './publication-origin'
import type { PublicationEvent } from './publication-origin'

type PublicationAction = {
  agencyId: string
  action: 'publication.record' | 'publication.distribute'
  targetId: string
}

export type PublishedRow = { id: string; sequence: number; organization_id: string; request: unknown }

function actionStore() {
  return getAuthRuntime().identityDb.withTables<{
    'public.admin_access_audit': {
      agency_id: string | null; action: string; target_id: string; actor_id: string
      occurred_at: string; recovered_from_request: string | null
    }
  }>()
}

export async function hasPublicationAction(db: Pool | PoolClient, { agencyId, action, targetId }: PublicationAction) {
  const query = actionStore().selectFrom('public.admin_access_audit').select('target_id')
    .where('agency_id', '=', agencyId).where('action', '=', action).where('target_id', '=', targetId).compile()
  return Boolean((await db.query(query.sql, [...query.parameters])).rowCount)
}

async function readPublicationOrigin(agencyId: string, publications: PublishedRow[]) {
  const references = publications.map(({ id, sequence, organization_id }) => ({ id, sequence, organization_id }))
  const { rows } = await sql<PublicationEvent>`
    SELECT p.id, e.actor_id, e.request_id, e.occurred_at::text AS occurred_at
    FROM jsonb_to_recordset(${JSON.stringify(references)}::jsonb) AS p(id text, sequence integer, organization_id text)
    JOIN audit.change_event e ON e.after_scope=p.organization_id
      AND e.after_key->>'agency_id'=${agencyId} AND e.after_key->>'id'=p.id
      AND e.after_values->>'sequence'=p.sequence::text
    WHERE e.relation='business.publications' AND e.operation='INSERT'
    ORDER BY e.occurred_at`.execute(changeHistory('portal'))
  return publicationOrigin(rows, publications.length)
}

export async function recoverPublicationAction(admin: PoolClient, staffAction: PublicationAction, publications: PublishedRow[]) {
  if (await hasPublicationAction(admin, staffAction)) return
  const { agencyId, action, targetId } = staffAction
  const origin = await readPublicationOrigin(agencyId, publications).catch(() => fail(503, 'Publication audit unavailable'))
  if (!origin) fail(503, 'Publication audit requires administrator review', { code: 'PUBLICATION_AUDIT_REVIEW_REQUIRED' })
  const insert = actionStore().insertInto('public.admin_access_audit').values({
    agency_id: agencyId, action, target_id: targetId, actor_id: origin.actorId,
    occurred_at: origin.occurredAt, recovered_from_request: origin.requestId,
  }).compile()
  await admin.query(insert.sql, [...insert.parameters])
}

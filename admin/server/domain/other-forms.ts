import type { H3Event } from 'h3'
import { sql } from 'kysely'
import { auditAdminAccess } from '../auth/accounts'
import { requireSameOrigin } from '../auth/request'
import { agencyTransaction, portalPublicationReader, portalPublisher } from '../database/portal'
import { body, exact } from './http'
import { category } from './publication'
import { listSubmissions } from './submissions'

export async function listOtherForms(agencyId: string, page: number) {
  const db = portalPublisher()
  const [categories, submissions, catalogue] = await Promise.all([
    db.query('SELECT id,title FROM business.other_form_categories WHERE agency_id=$1 ORDER BY id', [agencyId]),
    listSubmissions(agencyId, page),
    sql<{ id: string; kind: 'program' | 'stream'; title: unknown }>`
      SELECT DISTINCT ON (id) id, record->>'kind' AS kind, record->'title' AS title
      FROM business.funding_records WHERE agency_id=${agencyId} AND record->>'kind' IN ('program', 'stream')
      ORDER BY id, revision DESC`.execute(portalPublicationReader()),
  ])
  const choices = (kind: 'program' | 'stream') => catalogue.rows.filter(row => row.kind === kind)
    .map(({ id, title }) => category.parse({ id, title }))
  return {
    categories: categories.rows, ...submissions,
    programs: choices('program'), streams: choices('stream'),
  }
}

export async function saveOtherFormCategory(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const input = await body(event, category)
  return agencyTransaction(event, agencyId, async (db, admin, actor) => {
    const result = await db.query(
      'INSERT INTO business.other_form_categories VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [agencyId, input.id, JSON.stringify(input.title)],
    )
    if (result.rowCount) {
      await auditAdminAccess(admin, { actorId: actor.userId, action: 'category.create', targetId: input.id, agencyId })
    } else {
      const stored = (await db.query('SELECT id,title FROM business.other_form_categories WHERE agency_id=$1 AND id=$2',
        [agencyId, input.id])).rows[0]
      exact(stored, input)
    }
    return input
  })
}

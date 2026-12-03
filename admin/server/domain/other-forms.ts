import type { H3Event } from 'h3'
import { auditAdminAccess } from '../auth/accounts'
import { requireAdminAccess } from '../auth/access'
import { requireSameOrigin } from '../auth/request'
import { getAuthDb } from '../auth/runtime'
import { portalPublisher } from '../database/portal'
import { lock, transaction } from '../database/transaction'
import { body, exact } from './http'
import { latestFundingContexts } from './funding-browse'
import { readFundingCatalogue } from './manual-funding'
import { category, context } from './publication'

const reviewable = `
  SELECT s.id, s.revision,
    item->>'formId' AS "formId", item->'definition' AS definition, item->'answers' AS answers,
    e.payload->'context'->'title' AS "contextTitle", e.payload->>'submittedAt' AS "submittedAt",
    l.status, l."submissionState", l."requestsPending", l.terminal
  FROM business.submissions s
  JOIN business.submission_lifecycle l ON l.id=s.id
  JOIN business.exports e ON e.submission_id=s.id AND e.revision=s.revision AND e.kind='submission'
  CROSS JOIN LATERAL jsonb_array_elements(e.payload->'items') item
  WHERE s.agency_id=$1`

export async function listOtherForms(agencyId: string, page: number) {
  const db = getAuthDb()
  const [categories, submissions, contexts, catalogue] = await Promise.all([
    db.query('SELECT id,title FROM business.other_form_categories WHERE agency_id=$1 ORDER BY id', [agencyId]),
    portalPublisher().query(reviewable + ` ORDER BY e.sequence DESC, item->>'formId' LIMIT 101 OFFSET $2`, [agencyId, page * 100]),
    db.query<{ context: unknown }>(`SELECT context FROM (${latestFundingContexts}) latest WHERE context->>'kind'='agreement'`, [agencyId]),
    readFundingCatalogue(db, agencyId),
  ])
  const programs = new Map(catalogue.records.filter(item => item.kind === 'program').map(item => [item.id, item.title]))
  const streams = new Map(catalogue.records.filter(item => item.kind === 'stream').map(item => [item.id, item.title]))
  for (const row of contexts.rows) {
    const item = context.parse(row.context)
    if (item.program) programs.set(item.program.id, item.program.title)
    streams.set(item.streamId, item.streamTitle ?? streams.get(item.streamId) ?? { en: item.streamId, fr: item.streamId })
  }
  const choices = (values: typeof programs) => [...values].map(([id, title]) => ({ id, title }))
  return { categories: categories.rows, submissions: submissions.rows.slice(0, 100), hasMoreSubmissions: submissions.rows.length > 100, programs: choices(programs), streams: choices(streams) }
}

export async function saveOtherFormCategory(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const input = await body(event, category)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const actor = await requireAdminAccess(event, { action: 'write', agencyId }, db)
    const result = await db.query(
      'INSERT INTO business.other_form_categories VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [agencyId, input.id, JSON.stringify(input.title)],
    )
    if (result.rowCount) {
      await auditAdminAccess(db, { actorId: actor.userId, action: 'category.create', targetId: input.id, agencyId })
    } else {
      const stored = (await db.query('SELECT id,title FROM business.other_form_categories WHERE agency_id=$1 AND id=$2',
        [agencyId, input.id])).rows[0]
      exact(stored, input)
    }
    return input
  })
}

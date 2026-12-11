import { createError, defineEventHandler, getQuery, setHeader } from 'h3'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { Pool } from 'pg'
import { z } from 'zod'
import { auditFilters, validAuditDates, auditCursor } from '../../../../shared/audit-filters'
import { requireAdminAccess } from '../../../auth/access'
import { getAuthDb } from '../../../auth/runtime'

interface AuditDatabase {
  'audit.change_event': {
    id: string
    occurred_at: Date
    relation: string
    operation: 'INSERT' | 'UPDATE' | 'DELETE'
    database_actor: string
    actor_id: string | null
    request_id: string | null
    before_key: Record<string, unknown> | null
    after_key: Record<string, unknown> | null
    before_values: Record<string, unknown> | null
    after_values: Record<string, unknown> | null
  }
}

const filters = auditFilters.extend({
  operation: z.enum(['INSERT', 'UPDATE', 'DELETE']).optional(),
  relation: z.string().trim().min(1).max(128).optional(),
  before: auditCursor.optional(),
})

let adminReader: Kysely<AuditDatabase> | undefined
let portalReader: Kysely<AuditDatabase> | undefined

function reader(source: 'admin' | 'portal') {
  if (source === 'admin') return adminReader ??= new Kysely({ dialect: new PostgresDialect({ pool: getAuthDb() }) })
  const connectionString = process.env.ADMIN_PORTAL_AUDIT_DATABASE_URL
  if (!connectionString) throw createError({ statusCode: 503, statusMessage: 'Portal audit unavailable' })
  return portalReader ??= new Kysely({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 5000 }) }),
  })
}

export default defineEventHandler(async event => {
  await requireAdminAccess(event, { action: 'read-audit' })
  setHeader(event, 'Cache-Control', 'no-store')
  const parsed = filters.safeParse(getQuery(event))
  if (!parsed.success || !validAuditDates(parsed.data)) throw createError({ statusCode: 400, statusMessage: 'Invalid audit filters' })
  const { source, operation, before, requestId, actor, from, to, q, relation } = parsed.data
  let query = reader(source).selectFrom('audit.change_event').select([
    'id', 'occurred_at', 'relation', 'operation', 'database_actor', 'actor_id', 'request_id',
    'before_key', 'after_key', 'before_values', 'after_values',
    sql<string>`to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as('cursor_time'),
  ])
  if (operation) query = query.where('operation', '=', operation)
  if (requestId) query = query.where('request_id', '=', requestId)
  if (from) query = query.where('occurred_at', '>=', sql<Date>`${from}::date::timestamp AT TIME ZONE 'UTC'`)
  if (to) query = query.where('occurred_at', '<', sql<Date>`(${to}::date + 1)::timestamp AT TIME ZONE 'UTC'`)
  if (relation) query = query.where('relation', '=', relation)
  if (actor) query = query.where(sql<boolean>`coalesce(actor_id, database_actor) = ${actor}`)
  if (q) query = query.where(sql<boolean>`strpos(lower(concat_ws(' ', relation, operation, actor_id, database_actor,
    request_id::text, before_key::text, after_key::text)), lower(${q})) > 0`)
  if (before) query = query.where(sql<boolean>`(occurred_at, id) < (${before.time}::timestamptz, ${before.id}::uuid)`)
  let rows
  try {
    rows = await query.orderBy('occurred_at', 'desc').orderBy('id', 'desc').limit(26).execute()
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Audit history unavailable' })
  }
  const last = rows[24]
  return {
    items: rows.slice(0, 25).map(({ cursor_time: _cursorTime, ...row }) => row),
    next: rows.length > 25 && last ? last.cursor_time + ',' + last.id : null,
  }
})

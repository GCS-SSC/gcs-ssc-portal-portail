import { createError, defineEventHandler, getQuery, setHeader } from 'h3'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { Pool } from 'pg'
import { z } from 'zod'
import { requireAdminAccess } from '../../auth/access'

interface AccessDatabase {
  'audit.access_event': {
    id: string
    occurred_at: Date
    source: 'admin' | 'portal'
    target: 'admin' | 'portal'
    actor_id: string | null
    request_id: string | null
    operation: string
    duration_ms: number
    row_count: number | null
    outcome: 'success' | 'failed'
    transaction_outcome: 'committed' | 'rolled_back' | 'unknown'
  }
}

const cursor = z.object({
  time: z.iso.datetime(),
  id: z.uuid(),
})
const filters = z.object({
  source: z.enum(['admin', 'portal']).default('admin'),
  outcome: z.enum(['success', 'failed']).optional(),
  requestId: z.uuid().optional(),
  before: z.string().max(80).optional(),
})

let reader: Kysely<AccessDatabase> | undefined

function database() {
  const connectionString = process.env.ADMIN_ACCESS_LOG_READER_DATABASE_URL
  if (!connectionString) throw createError({ statusCode: 503, statusMessage: 'Access history unavailable' })
  return reader ??= new Kysely({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 5000 }) }),
  })
}

export default defineEventHandler(async event => {
  await requireAdminAccess(event, { action: 'read-audit' })
  setHeader(event, 'Cache-Control', 'no-store')
  const parsed = filters.safeParse(getQuery(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid access filters' })
  const { source, outcome, requestId, before } = parsed.data
  let query = database().selectFrom('audit.access_event').selectAll().where('source', '=', source)
  if (outcome) query = query.where('outcome', '=', outcome)
  if (requestId) query = query.where('request_id', '=', requestId)
  if (before) {
    const [time, id] = before.split(',')
    const parsedCursor = cursor.safeParse({ time, id })
    if (!parsedCursor.success) throw createError({ statusCode: 400, statusMessage: 'Invalid access cursor' })
    query = query.where(sql<boolean>`(occurred_at, id) < (${parsedCursor.data.time}::timestamptz, ${parsedCursor.data.id}::uuid)`)
  }
  try {
    const rows = await query.orderBy('occurred_at', 'desc').orderBy('id', 'desc').limit(26).execute()
    const last = rows[24]
    return { items: rows.slice(0, 25), next: rows.length > 25 && last ? last.occurred_at.toISOString() + ',' + last.id : null }
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Access history unavailable' })
  }
})

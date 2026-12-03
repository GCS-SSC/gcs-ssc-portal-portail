import { createError, defineEventHandler, getQuery, setHeader } from 'h3'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { Pool } from 'pg'
import { z } from 'zod'
import { requireAdminAccess } from '../../auth/access'
import { getAuthDb } from '../../auth/runtime'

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

const filters = z.object({
  source: z.enum(['admin', 'portal']).default('admin'),
  operation: z.enum(['INSERT', 'UPDATE', 'DELETE']).optional(),
  before: z.string().regex(/^[1-9][0-9]{0,18}$/).refine(id => BigInt(id) <= 9223372036854775807n).optional(),
  requestId: z.uuid().optional(),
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
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid audit filters' })
  const { source, operation, before, requestId } = parsed.data
  let query = reader(source).selectFrom('audit.change_event').select([
    'id', 'occurred_at', 'relation', 'operation', 'database_actor', 'actor_id', 'request_id',
    'before_key', 'after_key', 'before_values', 'after_values',
  ])
  if (operation) query = query.where('operation', '=', operation)
  if (requestId) query = query.where('request_id', '=', requestId)
  if (before) query = query.where('id', '<', sql<string>`${before}::bigint`)
  let rows
  try {
    rows = await query.orderBy('id', 'desc').limit(26).execute()
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Audit history unavailable' })
  }
  return { items: rows.slice(0, 25), next: rows.length > 25 ? rows[24]?.id ?? null : null }
})

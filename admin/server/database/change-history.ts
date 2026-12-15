import { createError } from 'h3'
import { Kysely, PostgresDialect } from 'kysely'
import { getAuthDb } from '../auth/runtime'
import { businessPool } from './audit'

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

let adminReader: Kysely<AuditDatabase> | undefined
let portalReader: Kysely<AuditDatabase> | undefined

export function changeHistory(source: 'admin' | 'portal') {
  if (source === 'admin') return adminReader ??= new Kysely({ dialect: new PostgresDialect({ pool: getAuthDb() }) })
  const connectionString = process.env.ADMIN_PORTAL_AUDIT_DATABASE_URL
  if (!connectionString) throw createError({ statusCode: 503, statusMessage: 'Portal audit unavailable' })
  return portalReader ??= new Kysely({
    dialect: new PostgresDialect({
      pool: businessPool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 5000 }, 'portal'),
    }),
  })
}

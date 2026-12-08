import { betterAuth } from 'better-auth'
import { businessPool } from '../database/audit'
import { Kysely, PostgresDialect } from 'kysely'

import type { AdminRole } from '@gcs-ssc-portal-portail/authorization'
import type { AgencySource } from './agencies'

interface IdentityDatabase {
  admin_agency: { id: string; acronym: string; name_en: string; name_fr: string; source: AgencySource }
  admin_agency_grant: { agency_id: string; user_id: string; role: AdminRole }
}

const minPasswordLength = 12

function createRuntime() {
  const { ADMIN_DATABASE_URL, ADMIN_AUTH_URL, ADMIN_AUTH_SECRET } = process.env
  if (!ADMIN_DATABASE_URL || !ADMIN_AUTH_URL || !ADMIN_AUTH_SECRET || ADMIN_AUTH_SECRET.length < 32) {
    throw new Error('Configure ADMIN_DATABASE_URL, ADMIN_AUTH_URL and an ADMIN_AUTH_SECRET of at least 32 characters')
  }

  const url = new URL(ADMIN_AUTH_URL)
  if (!['http:', 'https:'].includes(url.protocol) || ADMIN_AUTH_URL !== url.origin) {
    throw new Error('ADMIN_AUTH_URL must be a public origin')
  }

  const db = businessPool({ connectionString: ADMIN_DATABASE_URL, connectionTimeoutMillis: 5000 })
  const identityDb = new Kysely<IdentityDatabase>({ dialect: new PostgresDialect({ pool: db }) })
  const origins = [url.origin, ...(import.meta.dev ? (process.env.DEV_AUTH_ORIGINS?.split(',').filter(Boolean) ?? []) : [])]
  const auth = betterAuth({
    trustedOrigins: origins,
    database: { db: identityDb, type: 'postgres' },
    baseURL: url.origin,
    basePath: '/v1/auth',
    secret: ADMIN_AUTH_SECRET,
    advanced: { database: { generateId: false }, cookiePrefix: 'gcs-ssc-admin' },
    session: { cookieCache: { enabled: false } },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength }
  })

  return { auth, db, identityDb, origins }
}

let runtime: ReturnType<typeof createRuntime> | undefined

export function getAuthRuntime() {
  return runtime ??= createRuntime()
}

export function getAuthDb() {
  return getAuthRuntime().db
}

import { betterAuth } from 'better-auth'
import { businessPool } from '../database/audit'
import { Kysely, PostgresDialect } from 'kysely'


interface IdentityDatabase {
  portal_organization: { id: string; name: string }
  portal_membership: { organization_id: string; user_id: string; role: 'owner' | 'member' }
}

const minPasswordLength = 12

function createRuntime() {
  const { PORTAL_DATABASE_URL, PORTAL_AUTH_URL, PORTAL_AUTH_SECRET } = process.env
  if (!PORTAL_DATABASE_URL || !PORTAL_AUTH_URL || !PORTAL_AUTH_SECRET || PORTAL_AUTH_SECRET.length < 32) {
    throw new Error('Configure PORTAL_DATABASE_URL, PORTAL_AUTH_URL and a PORTAL_AUTH_SECRET of at least 32 characters')
  }

  const url = new URL(PORTAL_AUTH_URL)
  if (!['http:', 'https:'].includes(url.protocol) || PORTAL_AUTH_URL !== url.origin) {
    throw new Error('PORTAL_AUTH_URL must be a public origin')
  }

  const db = businessPool({ connectionString: PORTAL_DATABASE_URL, connectionTimeoutMillis: 5000 })
  const identityDb = new Kysely<IdentityDatabase>({ dialect: new PostgresDialect({ pool: db }) })
  const origins = [url.origin, ...(import.meta.dev ? (process.env.DEV_AUTH_ORIGINS?.split(',').filter(Boolean) ?? []) : [])]
  const auth = betterAuth({
    trustedOrigins: origins,
    database: { db: identityDb, type: 'postgres' },
    baseURL: url.origin,
    basePath: '/v1/auth',
    secret: PORTAL_AUTH_SECRET,
    advanced: { database: { generateId: false }, cookiePrefix: 'gcs-ssc-portal' },
    session: { cookieCache: { enabled: false } },
    emailAndPassword: { enabled: true, minPasswordLength }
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

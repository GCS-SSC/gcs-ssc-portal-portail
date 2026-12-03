import type { Pool } from 'pg'
import { businessPool } from './audit'
import { fail } from '../domain/http'

let publisher: Pool | undefined

export function portalPublisher() {
  const connectionString = process.env.ADMIN_PORTAL_DATABASE_URL
  if (!connectionString) fail(503, 'Portal publisher is unavailable')
  publisher ??= businessPool({ connectionString, connectionTimeoutMillis: 5_000 }, 'portal')
  return publisher
}

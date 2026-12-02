import { Pool } from 'pg'
import { fail } from '../domain/http'

let publisher: Pool | undefined

export function portalPublisher() {
  const connectionString = process.env.ADMIN_PORTAL_DATABASE_URL
  if (!connectionString) fail(503, 'Portal publisher is unavailable')
  publisher ??= new Pool({ connectionString, connectionTimeoutMillis: 5_000 })
  return publisher
}

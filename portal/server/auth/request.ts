import { attributeTransaction, auditActor } from '@gcs-ssc-portal-portail/audit'
import { createError, getHeader, getRequestHeaders } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { getAuthDb, getAuthRuntime } from './runtime'

function loadSession(event: H3Event) {
  const headers = new Headers()
  for (const [name, value] of Object.entries(getRequestHeaders(event))) {
    if (value !== undefined) headers.set(name, value)
  }
  return getAuthRuntime().auth.api.getSession({ headers, query: { disableRefresh: true } })
}

const sessions = new WeakMap<H3Event, ReturnType<typeof loadSession>>()

export async function requireIdentity(event: H3Event, transaction?: PoolClient) {
  let pending = sessions.get(event)
  if (!pending) {
    pending = loadSession(event)
    sessions.set(event, pending)
  }

  const identity = await pending
  if (!identity) throw createError({ statusCode: 401, statusMessage: 'Sign-in required' })

  auditActor(event, identity.user.id)

  if (transaction) {
    const active = await transaction.query(
      'SELECT id FROM "session" WHERE id = $1 AND "userId" = $2 AND "expiresAt" > now() FOR SHARE',
      [identity.session.id, identity.user.id]
    )
    if (!active.rowCount) throw createError({ statusCode: 401, statusMessage: 'Sign-in required' })
    await attributeTransaction(transaction, event, identity.user.id)
  }
  return identity.user
}

export function requireSameOrigin(event: H3Event) {
  if (!getAuthRuntime().origins.includes(getHeader(event, 'origin') ?? '')) {
    throw createError({ statusCode: 403, statusMessage: 'Invalid request origin' })
  }
}

export async function withAuthTransaction<T>(operation: (transaction: PoolClient) => Promise<T>): Promise<T> {
  const transaction = await getAuthDb().connect()
  let discardConnection = false
  try {
    await transaction.query('BEGIN')
    const result = await operation(transaction)
    await transaction.query('COMMIT')
    return result
  } catch (error) {
    try {
      await transaction.query('ROLLBACK')
    } catch {
      discardConnection = true
    }
    throw error
  } finally {
    transaction.release(discardConnection)
  }
}

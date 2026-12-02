import { createHash } from 'node:crypto'
import { createError, getRouterParam } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { requirePortalAccess } from './access'
import { withAuthTransaction } from './request'

export const scopeId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
export const organizationNameSchema = z.string().trim().min(1).max(120)

export function organizationIdFrom(event: H3Event): string {
  const result = scopeId.safeParse(getRouterParam(event, 'organizationId'))
  if (!result.success) throw createError({ statusCode: 400, statusMessage: 'Invalid organization identifier' })
  return result.data
}

export function invitationTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function auditPortalAccess(db: PoolClient, input: {
  actorId: string
  organizationId: string
  action: string
  targetId: string
}) {
  await db.query(
    'INSERT INTO portal_access_audit (actor_id, organization_id, action, target_id) VALUES ($1, $2, $3, $4)',
    [input.actorId, input.organizationId, input.action, input.targetId]
  )
}

export async function lockOrganization(db: PoolClient, organizationId: string) {
  const result = await db.query('SELECT id FROM portal_organization WHERE id = $1 FOR NO KEY UPDATE', [organizationId])
  if (!result.rowCount) throw createError({ statusCode: 404, statusMessage: 'Organization not found' })
}

export function withOrganizationOwner<T>(
  event: H3Event,
  organizationId: string,
  operation: (db: PoolClient, actorId: string) => Promise<T>
): Promise<T> {
  return withAuthTransaction(async (db) => {
    await lockOrganization(db, organizationId)
    const actor = await requirePortalAccess(event, { action: 'manage-members', organizationId }, db)
    return operation(db, actor.userId)
  })
}

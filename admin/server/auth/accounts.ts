import { randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import type { PoolClient } from 'pg'
import { z } from 'zod'

export const accountInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254).transform(email => email.toLowerCase()),
  password: z.string().min(12).max(128)
})

export async function insertAccount(db: PoolClient, account: z.infer<typeof accountInput>, passwordHash: string) {
  const id = randomUUID()
  const { rowCount } = await db.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, false, now(), now()) ON CONFLICT (email) DO NOTHING`,
    [id, account.name, account.email]
  )
  if (!rowCount) return null

  await db.query(
    `INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
     VALUES ($1, $2, 'credential', $2, $3, now(), now())`,
    [randomUUID(), id, passwordHash]
  )
  return { id, name: account.name, email: account.email }
}

export async function prepareAccount(account: z.infer<typeof accountInput>) {
  return hashPassword(account.password)
}

export async function auditAdminAccess(db: PoolClient, input: {
  actorId: string
  action: string
  targetId: string
  agencyId?: string
}) {
  await db.query(
    'INSERT INTO admin_access_audit (actor_id, action, target_id, agency_id) VALUES ($1, $2, $3, $4)',
    [input.actorId, input.action, input.targetId, input.agencyId ?? null]
  )
}

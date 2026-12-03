import { hashPassword } from 'better-auth/crypto'
import type { PoolClient } from 'pg'
import { z } from 'zod'

export const accountInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254).transform(email => email.toLowerCase()),
  password: z.string().min(12).max(128)
})

export async function insertAccount(db: PoolClient, account: z.infer<typeof accountInput>, passwordHash: string) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO "user" (name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES ($1, $2, false, now(), now()) ON CONFLICT (email) DO NOTHING RETURNING id`,
    [account.name, account.email]
  )
  const id = rows[0]?.id
  if (!id) return null

  await db.query(
    `INSERT INTO account ("accountId", "providerId", "userId", password, "createdAt", "updatedAt")
     VALUES ($1, 'credential', $1, $2, now(), now())`,
    [id, passwordHash]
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

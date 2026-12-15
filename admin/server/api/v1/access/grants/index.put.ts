import { createError, defineEventHandler, readValidatedBody } from 'h3'
import { adminRoles } from '../../../../../../shared/auth/admin'
import { z } from 'zod'
import { requireAdminAccess } from '../../../../auth/access'
import { auditAdminAccess } from '../../../../auth/accounts'
import { agencyIdSchema } from '../../../../../shared/agency'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)

const bodySchema = z.strictObject({
  userId: id,
  agencyId: agencyIdSchema,
  role: z.enum(adminRoles).nullable()
})

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const input = await readValidatedBody(event, bodySchema.parse)
  return withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    if (input.userId === actor.userId) {
      throw createError({ statusCode: 400, statusMessage: 'The root does not need an agency grant' })
    }
    const agency = await db.query('SELECT id FROM admin_agency WHERE id = $1', [input.agencyId])
    if (!agency.rowCount) throw createError({ statusCode: 404, statusMessage: 'Agency not found' })
    const target = await db.query('SELECT id FROM "user" WHERE id = $1 FOR KEY SHARE', [input.userId])
    if (!target.rowCount) throw createError({ statusCode: 404, statusMessage: 'Account not found' })
    if (input.role === null) {
      await db.query('DELETE FROM admin_agency_grant WHERE agency_id = $1 AND user_id = $2', [input.agencyId, input.userId])
    } else {
      await db.query(
        `INSERT INTO admin_agency_grant (agency_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (agency_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
        [input.agencyId, input.userId, input.role]
      )
    }
    await auditAdminAccess(db, {
      actorId: actor.userId,
      action: input.role === null ? 'grant.revoke' : `grant.set.${input.role}`,
      targetId: input.userId,
      agencyId: input.agencyId
    })
    return input
  })
})

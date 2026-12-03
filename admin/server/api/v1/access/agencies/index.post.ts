import { createError, defineEventHandler, readValidatedBody, setResponseStatus } from 'h3'
import { requireAdminAccess } from '../../../../auth/access'
import { auditAdminAccess } from '../../../../auth/accounts'
import { agencyInputSchema } from '../../../../auth/agencies'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const agency = await readValidatedBody(event, agencyInputSchema.parse)
  const created = await withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    const result = await db.query(
      'INSERT INTO admin_agency (id, name_en, name_fr, source) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [agency.id, agency.name.en, agency.name.fr, agency.source]
    )
    if (!result.rowCount) throw createError({ statusCode: 409, statusMessage: 'Agency already exists' })
    await auditAdminAccess(db, { actorId: actor.userId, action: 'agency.create', targetId: agency.id, agencyId: agency.id })
    return { ...agency, role: null }
  })
  setResponseStatus(event, 201)
  return created
})

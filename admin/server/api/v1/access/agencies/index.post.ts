import { defineEventHandler, readValidatedBody, setResponseStatus } from 'h3'
import { requireAdminAccess } from '../../../../auth/access'
import { auditAdminAccess } from '../../../../auth/accounts'
import { agencyInputSchema } from '../../../../../shared/agency'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const agency = await readValidatedBody(event, agencyInputSchema.parse)
  const created = await withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO admin_agency (name_en, name_fr, source, acronym) VALUES ($1, $2, $3, $4) RETURNING id',
      [agency.name.en, agency.name.fr, agency.source, agency.acronym]
    )
    const id = rows[0]!.id
    await auditAdminAccess(db, { actorId: actor.userId, action: 'agency.create', targetId: id, agencyId: id })
    return { ...agency, id, role: null }
  })
  setResponseStatus(event, 201)
  return created
})

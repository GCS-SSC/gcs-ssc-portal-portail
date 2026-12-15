import { createError, defineEventHandler, getRouterParam, readValidatedBody } from 'h3'
import { agencyExists } from '../../../../auth/facts'
import { requireAdminAccess } from '../../../../auth/access'
import { auditAdminAccess } from '../../../../auth/accounts'
import { agencyIdSchema, agencyRenameSchema } from '../../../../../shared/agency'
import type { AgencySource } from '../../../../../../shared/auth/admin'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const id = agencyIdSchema.safeParse(getRouterParam(event, 'agencyId'))
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid agency identifier' })
  const { acronym, name, expected } = await readValidatedBody(event, agencyRenameSchema.parse)
  return withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    const { rows } = await db.query<{ source: AgencySource }>(
      `UPDATE admin_agency SET name_en = $2, name_fr = $3, acronym = $4
       WHERE id = $1 AND name_en = $5 AND name_fr = $6 AND acronym = $7 RETURNING source`,
      [id.data, name.en, name.fr, acronym, expected.name.en, expected.name.fr, expected.acronym]
    )
    if (!rows[0]) {
      if (await agencyExists(db, id.data)) throw createError({ statusCode: 409, statusMessage: 'Agency changed' })
      throw createError({ statusCode: 404, statusMessage: 'Agency not found' })
    }
    await auditAdminAccess(db, { actorId: actor.userId, action: 'agency.rename', targetId: id.data, agencyId: id.data })
    return { id: id.data, acronym, name, source: rows[0].source, role: null }
  })
})

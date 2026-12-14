import { createError, defineEventHandler, getRouterParam, readValidatedBody } from 'h3'
import { z } from 'zod'
import { requireAdminAccess } from '../../../../auth/access'
import { auditAdminAccess } from '../../../../auth/accounts'
import { agencyAcronymSchema, agencyIdSchema, agencyNameSchema } from '../../../../auth/agencies'
import type { AgencySource } from '../../../../../../shared/auth/admin'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

const bodySchema = z.strictObject({ acronym: agencyAcronymSchema, name: agencyNameSchema })

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const id = agencyIdSchema.safeParse(getRouterParam(event, 'agencyId'))
  if (!id.success) throw createError({ statusCode: 400, statusMessage: 'Invalid agency identifier' })
  const { acronym, name } = await readValidatedBody(event, bodySchema.parse)
  return withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    const { rows } = await db.query<{ source: AgencySource }>(
      'UPDATE admin_agency SET name_en = $2, name_fr = $3, acronym = $4 WHERE id = $1 RETURNING source',
      [id.data, name.en, name.fr, acronym]
    )
    if (!rows[0]) throw createError({ statusCode: 404, statusMessage: 'Agency not found' })
    await auditAdminAccess(db, { actorId: actor.userId, action: 'agency.rename', targetId: id.data, agencyId: id.data })
    return { id: id.data, acronym, name, source: rows[0].source, role: null }
  })
})

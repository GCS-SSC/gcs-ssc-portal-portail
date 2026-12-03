import { randomUUID } from 'node:crypto'
import { defineEventHandler, readValidatedBody, setResponseStatus } from 'h3'
import { z } from 'zod'
import { requirePortalAccess } from '../../../auth/access'
import { auditPortalAccess, organizationNameSchema } from '../../../auth/organizations'
import { requireSameOrigin, withAuthTransaction } from '../../../auth/request'

const bodySchema = z.strictObject({ name: organizationNameSchema })

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requirePortalAccess(event, { action: 'identity' })
  const { name } = await readValidatedBody(event, bodySchema.parse)
  const id = randomUUID()
  const organization = await withAuthTransaction(async (db) => {
    const actor = await requirePortalAccess(event, { action: 'identity' }, db)
    await db.query('INSERT INTO portal_organization (id, name) VALUES ($1, $2)', [id, name])
    await db.query("INSERT INTO portal_membership (organization_id, user_id, role) VALUES ($1, $2, 'owner')", [id, actor.userId])
    await auditPortalAccess(db, { actorId: actor.userId, organizationId: id, action: 'organization.create', targetId: id })
    return { id, name, role: 'owner' }
  })
  setResponseStatus(event, 201)
  return organization
})

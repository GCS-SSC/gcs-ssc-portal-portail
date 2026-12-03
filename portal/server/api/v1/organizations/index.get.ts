import { defineEventHandler, setHeader } from 'h3'
import { requirePortalAccess } from '../../../auth/access'
import { getAuthRuntime } from '../../../auth/runtime'

export default defineEventHandler(async (event) => {
  const actor = await requirePortalAccess(event, { action: 'identity' })
  setHeader(event, 'Cache-Control', 'no-store')
  return getAuthRuntime().identityDb.selectFrom('portal_membership as m')
    .innerJoin('portal_organization as o', 'o.id', 'm.organization_id')
    .select(['o.id', 'o.name', 'm.role'])
    .where('m.user_id', '=', actor.userId)
    .orderBy('o.name').orderBy('o.id').execute()
})

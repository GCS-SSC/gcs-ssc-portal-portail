import { defineEventHandler, setHeader } from 'h3'
import { requireAdminAccess } from '../../../auth/access'
import { getAuthRuntime } from '../../../auth/runtime'

export default defineEventHandler(async (event) => {
  const actor = await requireAdminAccess(event, { action: 'identity' })
  setHeader(event, 'Cache-Control', 'no-store')
  const agencies = getAuthRuntime().identityDb.selectFrom('admin_agency as a')
    .leftJoin('admin_agency_grant as g', join => join.onRef('g.agency_id', '=', 'a.id').on('g.user_id', '=', actor.userId))
    .select(['a.id', 'a.acronym', 'a.name_en as nameEn', 'a.name_fr as nameFr', 'a.source', 'g.role'])
    .orderBy('a.name_en').orderBy('a.id')
  const rows = await (actor.isRoot ? agencies : agencies.where('g.user_id', 'is not', null)).execute()
  return {
    isRoot: actor.isRoot,
    agencies: rows.map(({ id, acronym, nameEn, nameFr, source, role }) => ({
      id, acronym, name: { en: nameEn, fr: nameFr }, source, role
    }))
  }
})

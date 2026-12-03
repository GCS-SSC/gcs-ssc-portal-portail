import { defineEventHandler } from 'h3'
import { requireAdminAccess } from '../../../../../auth/access'
import { requireSameOrigin } from '../../../../../auth/request'
import { getAuthDb } from '../../../../../auth/runtime'
import { param } from '../../../../../domain/http'

export default defineEventHandler(async event => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'write', agencyId: param(event, 'agencyId') })
  const { rows } = await getAuthDb().query<{ id: string }>("SELECT nextval('public.record_id_seq')::text AS id")
  return rows[0]
})

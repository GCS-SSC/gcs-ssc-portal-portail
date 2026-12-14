import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../auth/access'
import { requireSameOrigin } from '../../../../../auth/request'
import { param } from '../../../../../domain/http'
import { saveSharedOpportunity } from '../../../../../domain/opportunities'

export default defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return saveSharedOpportunity(event, agencyId)
})

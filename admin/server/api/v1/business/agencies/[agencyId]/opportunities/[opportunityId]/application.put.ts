import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../../auth/access'
import { requireSameOrigin } from '../../../../../../../auth/request'
import { saveApplicationSetup } from '../../../../../../../domain/application-setup'
import { param } from '../../../../../../../domain/http'

export default defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return saveApplicationSetup(event, agencyId, param(event, 'opportunityId'))
})

import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../../auth/access'
import { readApplicationSetup } from '../../../../../../../domain/application-setup'
import { param } from '../../../../../../../domain/http'

export default defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return readApplicationSetup(agencyId, param(event, 'opportunityId'))
})

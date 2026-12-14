import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../../auth/access'
import { param } from '../../../../../../../domain/http'
import { opportunityActivity } from '../../../../../../../domain/opportunity-reports'

export default defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const opportunityId = param(event, 'opportunityId')
  return opportunityActivity(agencyId, opportunityId)
})

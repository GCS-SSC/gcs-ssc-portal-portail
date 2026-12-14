import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../auth/access'
import { readSharedOpportunities } from '../../../../../domain/opportunities'
import { fail, param } from '../../../../../domain/http'

export default defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    return await readSharedOpportunities(agencyId)
  } catch {
    fail(503, 'Opportunities unavailable')
  }
})

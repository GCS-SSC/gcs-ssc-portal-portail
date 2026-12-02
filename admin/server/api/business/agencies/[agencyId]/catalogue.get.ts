import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../auth/access'
import { getAuthDb } from '../../../../auth/runtime'
import { fail, param } from '../../../../domain/http'
import { readFundingCatalogue } from '../../../../domain/manual-funding'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  const access = await requireAdminAccess(event, { action: 'read', agencyId })
  if (access.agencySource !== 'manual') fail(403, 'Manual catalogue is unavailable for extension agencies')
  return readFundingCatalogue(getAuthDb(), agencyId)
})

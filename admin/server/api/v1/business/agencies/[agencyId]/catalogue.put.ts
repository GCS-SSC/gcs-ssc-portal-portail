import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../auth/access'
import { fail, param } from '../../../../../domain/http'
import { saveFundingCatalogue } from '../../../../../domain/manual-funding'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  const access = await requireAdminAccess(event, { action: 'write', agencyId })
  if (access.agencySource !== 'manual') fail(403, 'Extension funding is read-only')
  return saveFundingCatalogue(event, agencyId)
})

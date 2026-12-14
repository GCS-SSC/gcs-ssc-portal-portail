import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../../../../auth/access'
import { param } from '../../../../../../../../../domain/http'
import { readReport } from '../../../../../../../../../domain/opportunity-reports'

export default defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const opportunityId = param(event, 'opportunityId')
  return readReport(event, agencyId, opportunityId, { kind: 'record', submissionId: param(event, 'submissionId') })
})

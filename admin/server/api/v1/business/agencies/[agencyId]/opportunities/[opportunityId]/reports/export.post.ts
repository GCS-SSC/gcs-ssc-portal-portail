import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../../../auth/access'
import { requireSameOrigin } from '../../../../../../../../auth/request'
import { body, param } from '../../../../../../../../domain/http'
import { exportRequest, readReport } from '../../../../../../../../domain/opportunity-reports'

export default defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const opportunityId = param(event, 'opportunityId')
  const input = await body(event, exportRequest)
  const csv = await readReport(event, agencyId, opportunityId, input)
  setResponseHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
  setResponseHeader(event, 'Content-Disposition', 'attachment; filename="applications-' + input.kind + '.csv"')
  return csv
})

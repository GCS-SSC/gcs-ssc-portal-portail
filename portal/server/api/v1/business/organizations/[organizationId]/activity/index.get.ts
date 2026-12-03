import { defineEventHandler, setResponseHeader } from 'h3'
import { requirePortalAccess } from '../../../../../../auth/access'
import { listApplicantActivity } from '../../../../../../domain/applicant'
import { param } from '../../../../../../domain/http'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await requirePortalAccess(event, { action: 'member', organizationId: param(event, 'organizationId') })
  return listApplicantActivity(event)
})

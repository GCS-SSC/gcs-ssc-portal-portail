import { defineEventHandler, setResponseHeader } from 'h3'
import { requirePortalAccess } from '../../../../../../../../../../../auth/access'
import { param } from '../../../../../../../../../../../domain/http'
import { withdrawSubmission } from '../../../../../../../../../../../domain/applicant'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await requirePortalAccess(event, { action: 'member', organizationId: param(event, 'organizationId') })
  return withdrawSubmission(event)
})

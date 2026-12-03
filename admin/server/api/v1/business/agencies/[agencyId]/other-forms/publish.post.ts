import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../auth/access'
import { param } from '../../../../../../domain/http'
import { distributeOtherForm } from '../../../../../../domain/authoring'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  return distributeOtherForm(event, agencyId)
})

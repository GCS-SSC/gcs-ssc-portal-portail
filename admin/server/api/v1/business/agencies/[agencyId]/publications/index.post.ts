import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../auth/access'
import { param } from '../../../../../../domain/http'
import { createPublication } from '../../../../../../domain/authoring'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await requireAdminAccess(event, { action: 'write', agencyId: param(event, 'agencyId') })
  return createPublication(event)
})

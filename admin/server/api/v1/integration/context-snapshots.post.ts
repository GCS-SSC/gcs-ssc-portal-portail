import { defineEventHandler, setResponseHeader } from 'h3'
import { requireIntegrationAccess } from '../../../auth/access'
import { pushContextSnapshot } from '../../../domain/authoring'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await requireIntegrationAccess(event, 'context:write')
  return pushContextSnapshot(event)
})

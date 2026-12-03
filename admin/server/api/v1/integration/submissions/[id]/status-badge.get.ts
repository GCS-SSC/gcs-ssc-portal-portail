import { defineEventHandler, setResponseHeader } from 'h3'
import { requireIntegrationAccess } from '../../../../../auth/access'
import { submissionStatusBadge } from '../../../../../domain/integration'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const scope = await requireIntegrationAccess(event, 'submissions:ack')
  return submissionStatusBadge(event, scope)
})

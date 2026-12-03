import { defineEventHandler, setResponseHeader } from 'h3'
import { requireIntegrationAccess } from '../../../../../auth/access'
import { acknowledge } from '../../../../../domain/integration'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await requireIntegrationAccess(event, 'submissions:ack')
  return acknowledge(event)
})

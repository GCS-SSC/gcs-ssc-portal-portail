import { throwApiError } from '@gcs-ssc-portal-portail/api-errors/h3'
import { defineEventHandler, setResponseHeader } from 'h3'
import { requireIntegrationAccess } from '../../../auth/access'
import { getAuthDb } from '../../../auth/runtime'

export default defineEventHandler(async event => {
  const { agencyId, connectionId } = await requireIntegrationAccess(event, 'submissions:read')
  const { rows: [agency] } = await getAuthDb().query<{ en: string; fr: string }>(
    'SELECT name_en AS en, name_fr AS fr FROM admin_agency WHERE id = $1', [agencyId]
  )
  if (!agency) throwApiError(404, 'Agency not found')
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return { agencyId, connectionId, agencyName: agency }
})

import { defineEventHandler, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../auth/access'
import { getAuthDb } from '../../../../../auth/runtime'
import { readAgencyFiscalYears } from '../../../../../domain/agency-fiscal-years'
import { param } from '../../../../../domain/http'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  return readAgencyFiscalYears(getAuthDb(), agencyId)
})

import { readApiError } from 'gcs-common-api-errors'
import { defineEventHandler, getQuery, getRequestURL, setResponseHeader, setResponseStatus } from 'h3'
import { readRouteId } from 'portal-portail-record-ids'
import { hasFundingPage } from '../../app/domain/agencyFunding'
import { isInvalidBudgetReference } from '../../app/domain/budgetSetup'
import { requireAdminAccess } from '../auth/access'
import { portalPublisher } from '../database/portal'

export default defineEventHandler(async event => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  const { pathname } = getRequestURL(event)
  if (!/^\/(en\/funding|fr\/financement)\/?$/.test(pathname)) return
  const query = getQuery(event)
  const invalidBudget = isInvalidBudgetReference(query.budget)
  if (query.record === undefined && !invalidBudget) return
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const agencyId = readRouteId('agency', query.agency)
  const recordId = readRouteId('record', query.record)
  if (invalidBudget || typeof agencyId !== 'string' || !agencyId || typeof recordId !== 'string' || !recordId) {
    setResponseStatus(event, 404)
    return
  }
  try {
    await requireAdminAccess(event, { action: 'read', agencyId })
  } catch (error) {
    const { status } = readApiError(error)
    if (status === 401 || status === 403 || status === 404) return
    throw error
  }
  const { rows } = await portalPublisher().query<{ kind: string }>(
    `SELECT record->>'kind' AS kind FROM business.funding_records
      WHERE agency_id=$1 AND id=$2 ORDER BY revision DESC LIMIT 1`, [agencyId, recordId],
  )
  if (!hasFundingPage(rows[0]?.kind)) setResponseStatus(event, 404)
})

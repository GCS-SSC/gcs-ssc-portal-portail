import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { z } from 'zod'
import { fundingCatalogueView } from '../../../../../../app/domain/agencyFunding'
import { requireAdminAccess } from '../../../../../auth/access'
import { getAuthDb } from '../../../../../auth/runtime'
import { fail, id, param, parse } from '../../../../../domain/http'
import { readFundingCatalogue } from '../../../../../domain/manual-funding'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  const access = await requireAdminAccess(event, { action: 'read', agencyId })
  if (access.agencySource !== 'manual') fail(403, 'Manual catalogue is unavailable for extension agencies')
  const query = parse(z.object({ view: z.literal('browse').optional(), record: id.optional() }), getQuery(event))
  const catalogue = await readFundingCatalogue(getAuthDb(), agencyId)
  return query.view === 'browse' ? fundingCatalogueView(catalogue, query.record) : catalogue
})

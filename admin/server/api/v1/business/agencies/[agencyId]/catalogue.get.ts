import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { z } from 'zod'
import { fundingCatalogueView } from '../../../../../../app/domain/agencyFunding'
import { requireAdminAccess } from '../../../../../auth/access'
import { getAuthDb } from '../../../../../auth/runtime'
import { id, param, parse } from '../../../../../domain/http'
import { portalPublisher } from '../../../../../database/portal'
import { readFundingCatalogue } from '../../../../../domain/manual-funding'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'read', agencyId })
  const query = parse(z.object({ view: z.literal('browse').optional(), record: id.optional() }), getQuery(event))
  const db = getAuthDb()
  const catalogue = await readFundingCatalogue(db, agencyId)
  if (query.view !== 'browse') return catalogue
  const view = fundingCatalogueView(catalogue, query.record)
  const stream = view.records.find(record => record.id === query.record && record.kind === 'stream')
  const children = stream ? view.records.filter(record => record.parentId === stream.id
    && record.kind === 'agreement').map(record => record.id) : []
  const { rows } = children.length ? await portalPublisher().query<{ id: string }>(
    `SELECT DISTINCT context_id AS id FROM business.contexts
      WHERE agency_id=$1 AND context_id=ANY($2::text[]) AND context->>'streamId'=$3`,
    [agencyId, children, stream?.id],
  ) : { rows: [] }
  return { ...view, configuredContextIds: rows.map(row => row.id) }
})

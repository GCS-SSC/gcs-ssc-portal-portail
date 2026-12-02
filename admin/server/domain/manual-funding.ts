import type { H3Event } from 'h3'
import type { Pool } from 'pg'
import { isDeepStrictEqual } from 'node:util'
import { fundingCatalogue, fundingCatalogueWrite } from '../../app/domain/agencyFunding'
import { requireAdminAccess } from '../auth/access'
import { requireSameOrigin } from '../auth/request'
import { getAuthDb } from '../auth/runtime'
import { transaction, lock } from '../database/transaction'
import { body, fail, parse } from './http'

export async function readFundingCatalogue(db: Pick<Pool, 'query'>, agencyId: string) {
  const { rows } = await db.query<{ revision: number; records: unknown }>(
    'SELECT revision, records FROM business.manual_funding WHERE agency_id=$1', [agencyId],
  )
  return parse(fundingCatalogue, rows[0] ?? { revision: 0, records: [] })
}

export async function saveFundingCatalogue(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const { expectedRevision, records } = await body(event, fundingCatalogueWrite)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    const access = await requireAdminAccess(event, { action: 'write', agencyId }, db)
    if (access.agencySource !== 'manual') fail(403, 'Extension funding is read-only')
    const current = await readFundingCatalogue(db, agencyId)
    if (current.revision === expectedRevision + 1 && isDeepStrictEqual(current.records, records)) return current
    if (current.revision !== expectedRevision || current.revision === 2147483647) fail(409, 'Catalogue revision changed')
    const byId = new Map(records.map(item => [item.id, item]))
    for (const prior of current.records) {
      const item = byId.get(prior.id)
      if (!item || item.kind !== prior.kind || item.parentId !== prior.parentId) fail(409, 'Catalogue record identity cannot change')
    }
    const next = { revision: expectedRevision + 1, records }
    await db.query(`INSERT INTO business.manual_funding (agency_id, revision, records) VALUES ($1,$2,$3)
      ON CONFLICT (agency_id) DO UPDATE SET revision=EXCLUDED.revision, records=EXCLUDED.records`,
    [agencyId, next.revision, JSON.stringify(records)])
    return next
  })
}

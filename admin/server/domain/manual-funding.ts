import type { H3Event } from 'h3'
import type { Pool } from 'pg'
import { isDeepStrictEqual } from 'node:util'
import type { FundingRecord } from '../../app/domain/agencyFunding'
import { catalogueKinds, fundingCatalogue, fundingCatalogueWrite } from '../../app/domain/agencyFunding'
import { requireSameOrigin } from '../auth/request'
import { agencyTransaction, portalPublisher } from '../database/portal'
import { readAgencyFiscalYears } from './agency-fiscal-years'
import { body, fail, parse } from './http'

type Reader = Pick<Pool, 'query'>

function sharedRecord(item: FundingRecord) {
  return catalogueKinds.some(kind => kind === item.kind)
}

export async function readFundingCatalogue(admin: Reader, agencyId: string, portal: Reader = portalPublisher()) {
  const [configuration, shared] = await Promise.all([
    admin.query<{ revision: number; records: unknown[] }>(
      'SELECT revision, records FROM business.manual_funding WHERE agency_id=$1', [agencyId],
    ),
    portal.query<{ revision: number; record: unknown }>(
      'SELECT DISTINCT ON (id) revision, record FROM business.funding_records WHERE agency_id=$1 ORDER BY id, revision DESC',
      [agencyId],
    ),
  ])
  const setup = configuration.rows[0]
  return parse(fundingCatalogue, {
    revision: shared.rows.reduce((latest, row) => Math.max(latest, row.revision), setup?.revision ?? 0),
    records: [...shared.rows.map(row => row.record), ...setup?.records ?? []],
  })
}

function sameRecords(records: FundingRecord[], previous: Map<string, FundingRecord>) {
  return records.length === previous.size && records.every(item => isDeepStrictEqual(item, previous.get(item.id)))
}

export async function saveFundingCatalogue(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const { expectedRevision, records, expectedFiscalYears = [] } = await body(event, fundingCatalogueWrite)
  return agencyTransaction(event, agencyId, async (portal, admin) => {
    const current = await readFundingCatalogue(admin, agencyId, portal)
    const priorById = new Map(current.records.map(item => [item.id, item]))
    const replay = current.revision === expectedRevision + 1 && sameRecords(records, priorById)
    if (!replay && (current.revision !== expectedRevision || current.revision === 2147483647)) fail(409, 'Catalogue revision changed')
    const assignments = records.filter(item => item.kind === 'budget'
      && (!priorById.has(item.id) || item.fiscalYear !== priorById.get(item.id)?.fiscalYear))
    if (expectedFiscalYears.length) {
      const referenced = new Set((replay ? records : assignments).map(item => item.fiscalYear))
      if (expectedFiscalYears.some(year => !referenced.has(year.year))) fail(400, 'Unrelated fiscal year definition')
      const years = await readAgencyFiscalYears(admin, agencyId)
      if (expectedFiscalYears.some(year => !isDeepStrictEqual(year, years.find(item => item.year === year.year)))) {
        fail(409, 'Fiscal year changed')
      }
    }
    if (replay) return current
    const byId = new Map(records.map(item => [item.id, item]))
    const populatedCategories = new Set(current.records.filter(item => item.kind === 'streamLineItem').map(item => item.parentId))
    for (const prior of current.records) {
      const item = byId.get(prior.id)
      if (!item && prior.kind === 'streamLineItem') continue
      if (!item && prior.kind === 'streamCategory' && !populatedCategories.has(prior.id)) continue
      if (!item && prior.kind === 'lineItem') {
        const parent = prior.parentId ? priorById.get(prior.parentId) : undefined
        const category = parent?.kind === 'subsection' && parent.parentId ? priorById.get(parent.parentId) : parent
        if (category?.kind === 'category' && category.parentId && priorById.get(category.parentId)?.kind === 'budget') continue
      }
      if (!item || item.kind !== prior.kind || item.parentId !== prior.parentId) fail(409, 'Catalogue record identity cannot change')
      if (item.streamCategoryId !== prior.streamCategoryId) fail(409, 'The source cost category cannot change')
      if (prior.fiscalYear !== undefined && item.fiscalYear !== prior.fiscalYear) fail(409, 'The assigned fiscal year cannot change')
    }
    if (records.some(item => !priorById.has(item.id) && (
      (item.kind === 'category' && !item.streamCategoryId) || item.kind === 'subsection'
      || (item.kind === 'lineItem' && !byId.get(item.parentId ?? '')?.streamCategoryId)
    ))) fail(400, 'New budget lines must use a stream cost category')
    if (assignments.length) {
      const agreements = [...new Set(assignments.map(item => item.parentId))]
      const { rows } = await portal.query<{ agreement: string; id: string; period: string }>(`
        SELECT latest.context_id AS agreement, entry->>'fiscalYearId' AS id, entry->'balance'->>'periodStart' AS period
        FROM (SELECT DISTINCT ON (context_id) context_id, context FROM business.contexts
          WHERE agency_id=$1 AND context_id=ANY($2::text[])
          ORDER BY context_id, revision DESC) latest
        CROSS JOIN LATERAL jsonb_array_elements(latest.context->'financial') entry`, [agencyId, agreements])
      for (const budget of assignments) {
        const year = expectedFiscalYears.find(item => item.year === budget.fiscalYear)
        if (!year) fail(400, 'Select a fiscal year defined by this agency')
        if (rows.some(item => item.agreement === budget.parentId && (
          item.id === budget.id ? item.period !== year.periodStart : item.period.startsWith(`${year.year}-`)
        ))) fail(409, 'Fiscal year conflicts with existing agreement financial records')
      }
    }
    const changed = records.filter(item => !isDeepStrictEqual(item, priorById.get(item.id)))
    const shared = changed.filter(sharedRecord)
    const configurationChanged = shared.length !== changed.length || current.records.some(item => !byId.has(item.id))
    if (shared.length && configurationChanged) fail(400, 'Save funding records and configuration separately')
    if (!shared.length && !configurationChanged) return current
    const revision = expectedRevision + 1
    if (shared.length) {
      await portal.query(`INSERT INTO business.funding_records (agency_id, id, revision, record)
        SELECT $1, item->>'id', $2, item FROM jsonb_array_elements($3::jsonb) item`,
      [agencyId, revision, JSON.stringify(shared)])
    } else {
      const configuration = records.filter(item => !sharedRecord(item))
      await admin.query(`INSERT INTO business.manual_funding (agency_id, revision, records) VALUES ($1,$2,$3)
        ON CONFLICT (agency_id) DO UPDATE SET revision=EXCLUDED.revision, records=EXCLUDED.records`,
      [agencyId, revision, JSON.stringify(configuration)])
    }
    return { revision, records }
  })
}

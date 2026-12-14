import { defineEventHandler } from 'h3'
import { agencyFiscalYear, fiscalYearAssigned } from '../../../../../../app/domain/agencyFiscalYears'
import { requireAdminAccess } from '../../../../../auth/access'
import { requireSameOrigin } from '../../../../../auth/request'
import { getAuthDb } from '../../../../../auth/runtime'
import { lock, transaction } from '../../../../../database/transaction'
import { readAgencyFiscalYears } from '../../../../../domain/agency-fiscal-years'
import { readFundingCatalogue } from '../../../../../domain/manual-funding'
import { body, fail, param } from '../../../../../domain/http'

export default defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  const year = await body(event, agencyFiscalYear)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    await requireAdminAccess(event, { action: 'write', agencyId }, db)
    const { records } = await readFundingCatalogue(db, agencyId)
    if (fiscalYearAssigned(records, year.year)) fail(409, 'A budget uses this fiscal year')
    const removed = await db.query(`DELETE FROM business.agency_fiscal_years
      WHERE agency_id=$1 AND year=$2 AND label=$3 AND starts_on=$4`,
    [agencyId, year.year, year.label, year.periodStart + '-01'])
    if (!removed.rowCount) fail(409, 'Fiscal year changed')
    return readAgencyFiscalYears(db, agencyId)
  })
})

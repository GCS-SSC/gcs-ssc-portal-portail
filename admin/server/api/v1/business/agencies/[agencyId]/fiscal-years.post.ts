import { defineEventHandler } from 'h3'
import { agencyFiscalYear } from '../../../../../../app/domain/agencyFiscalYears'
import { requireAdminAccess } from '../../../../../auth/access'
import { requireSameOrigin } from '../../../../../auth/request'
import { getAuthDb } from '../../../../../auth/runtime'
import { lock, transaction } from '../../../../../database/transaction'
import { readAgencyFiscalYears } from '../../../../../domain/agency-fiscal-years'
import { body, fail, param } from '../../../../../domain/http'

export default defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  const year = await body(event, agencyFiscalYear)
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    await requireAdminAccess(event, { action: 'write', agencyId }, db)
    const current = await readAgencyFiscalYears(db, agencyId)
    const existing = current.find(item => item.year === year.year)
    if (existing?.label === year.label && existing.periodStart === year.periodStart) return current
    if (existing || current.some(item => Math.abs(Number(item.periodStart.slice(0, 4)) * 12 + Number(item.periodStart.slice(5))
      - Number(year.periodStart.slice(0, 4)) * 12 - Number(year.periodStart.slice(5))) < 12)) fail(409, 'Fiscal year overlaps an existing year')
    await db.query('INSERT INTO business.agency_fiscal_years VALUES ($1,$2,$3,$4)',
      [agencyId, year.year, year.label, year.periodStart + '-01'])
    return readAgencyFiscalYears(db, agencyId)
  })
})

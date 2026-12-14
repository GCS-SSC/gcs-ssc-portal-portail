import type { Pool } from 'pg'
import { agencyFiscalYears } from '../../app/domain/agencyFiscalYears'
import { parse } from './http'

export async function readAgencyFiscalYears(db: Pick<Pool, 'query'>, agencyId: string) {
  const { rows } = await db.query(`SELECT year, label, to_char(starts_on, 'YYYY-MM') AS "periodStart"
    FROM business.agency_fiscal_years WHERE agency_id=$1 ORDER BY year DESC`, [agencyId])
  return parse(agencyFiscalYears, rows)
}

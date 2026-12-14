import type { FundingRecord } from './agencyFunding'
import { z } from 'zod'

export const fiscalYearNumber = z.number().int().min(1900).max(2100)
export const agencyFiscalYear = z.strictObject({
  year: fiscalYearNumber,
  label: z.string().trim().min(1).max(32),
  periodStart: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
}).refine(value => value.periodStart.startsWith(`${value.year}-`), {
  path: ['periodStart'], message: 'The start month must be in the fiscal year’s starting calendar year.',
})
export type AgencyFiscalYear = z.infer<typeof agencyFiscalYear>
export const agencyFiscalYears = z.array(agencyFiscalYear)

export function fiscalYearAssigned(records: readonly FundingRecord[], year: number) {
  return records.some(record => record.kind === 'budget' && record.fiscalYear === year)
}

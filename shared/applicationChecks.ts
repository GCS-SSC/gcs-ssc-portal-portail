import { z } from 'zod'

export const applicationChecksSchema = z.strictObject({
  eligible: z.boolean(),
  legalName: z.string().optional(),
  organizationType: z.string().optional(),
  registeredAddress: z.string().optional(),
  confirmed: z.boolean().optional(),
  amountCents: z.number().int().nonnegative().optional(),
  spendingLocation: z.string().optional(),
})

export type ApplicationChecks = z.infer<typeof applicationChecksSchema>
type AwardRange = { minimumCents?: number; maximumCents?: number }

export function applicationCheckErrors(checks: ApplicationChecks, range: AwardRange) {
  const errors: Partial<Record<keyof ApplicationChecks, 'required' | 'range'>> = {}
  if (!checks.eligible) errors.eligible = 'required'
  for (const field of ['legalName', 'organizationType', 'registeredAddress', 'spendingLocation'] as const) {
    if (!checks[field]?.trim()) errors[field] = 'required'
  }
  if (!checks.confirmed) errors.confirmed = 'required'
  const amount = checks.amountCents
  if (amount === undefined) errors.amountCents = 'required'
  else if (!Number.isSafeInteger(amount) || amount < (range.minimumCents ?? 0)
    || (range.maximumCents !== undefined && amount > range.maximumCents)) errors.amountCents = 'range'
  return errors
}

export function applicationChecksComplete(checks: ApplicationChecks, range: AwardRange) {
  return Object.keys(applicationCheckErrors(checks, range)).length === 0
}

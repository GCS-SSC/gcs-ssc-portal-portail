import { z } from 'zod'
import { agencySources } from '../../../shared/auth/admin'

export const agencyIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
const agencyName = z.string().trim().min(1).max(255)
export const agencyNameSchema = z.strictObject({ en: agencyName, fr: agencyName })

export const agencyAcronymSchema = z.string().trim().min(1).max(24)

export const agencyInputSchema = z.strictObject({
  acronym: agencyAcronymSchema,
  name: agencyNameSchema,
  source: z.enum(agencySources),
})

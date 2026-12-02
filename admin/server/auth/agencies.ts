import { z } from 'zod'

export const agencyIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
const agencyName = z.string().trim().min(1).max(255)
export const agencyNameSchema = z.strictObject({ en: agencyName, fr: agencyName })
const agencySourceSchema = z.enum(['manual', 'extension'])
export type AgencySource = z.infer<typeof agencySourceSchema>

export const agencyInputSchema = z.strictObject({
  id: agencyIdSchema,
  name: agencyNameSchema,
  source: agencySourceSchema
})

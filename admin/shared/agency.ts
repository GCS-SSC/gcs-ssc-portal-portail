import { z } from 'zod'
import { agencySources } from '../../shared/auth/admin'

export const agencyIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
const agencyName = z.string().trim().min(1).max(255)
const agencyDetails = z.strictObject({
  acronym: z.string().trim().min(1).max(24),
  name: z.strictObject({ en: agencyName, fr: agencyName }),
})
export const agencyInputSchema = agencyDetails.extend({ source: z.enum(agencySources) })
export const agencyRenameSchema = agencyDetails.extend({ expected: agencyDetails })

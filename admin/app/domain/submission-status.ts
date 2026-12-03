import { z } from 'zod'

export const statusColours = ['neutral', 'blue', 'green', 'amber', 'red'] as const
const statusLabel = z.string().trim().min(1).max(120)
export const submissionStatus = z.strictObject({
  label: z.strictObject({ en: statusLabel, fr: statusLabel }),
  colour: z.enum(statusColours),
  terminal: z.boolean(),
})

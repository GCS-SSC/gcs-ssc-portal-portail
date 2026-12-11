import { z } from 'zod'

export const auditFilters = z.object({
  source: z.enum(['admin', 'portal']).default('admin'),
  requestId: z.uuid().optional(),
  actor: z.string().trim().min(1).max(128).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  q: z.string().trim().min(1).max(120).optional(),
})

export function validAuditDates(filters: { from?: string; to?: string }) {
  return !filters.from || !filters.to || filters.from <= filters.to
}

export const auditTransactionOutcomes = ['committed', 'rolled_back', 'unknown'] as const

export const auditCursor = z.string().max(80).regex(/^[^,]+,[^,]+$/).transform(value => {
  const [time, id] = value.split(',')
  return { time, id }
}).pipe(z.object({ time: z.iso.datetime(), id: z.uuid() }))

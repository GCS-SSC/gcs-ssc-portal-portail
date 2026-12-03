import { z } from 'zod'

export const auditFilters = z.object({
  source: z.enum(['admin', 'portal']).default('admin'),
  requestId: z.string().regex(/^[A-Za-z0-9_-]{21,36}$/).optional(),
  actor: z.string().trim().min(1).max(128).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  q: z.string().trim().min(1).max(120).optional(),
})

export function validAuditDates(filters: { from?: string; to?: string }) {
  return !filters.from || !filters.to || filters.from <= filters.to
}

export const auditTransactionOutcomes = ['committed', 'rolled_back', 'unknown'] as const

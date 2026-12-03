import { z } from 'zod'
import { id } from './http'

export const agreementNumber = z.string().trim().min(1).max(128)
export const audience = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('all') }),
  z.strictObject({ kind: z.literal('program'), id }),
  z.strictObject({ kind: z.literal('stream'), id }),
  z.strictObject({ kind: z.literal('agreements'), numbers: z.array(agreementNumber).min(1).max(1000) }),
])

type Agreement = { contextId: string; connectionId: string | null; number: string; programId?: string; streamId: string }

export function selectOtherFormAudience<T extends Agreement>(agreements: T[], target: z.infer<typeof audience>) {
  switch (target.kind) {
    case 'all': return agreements
    case 'program': return agreements.filter(item => item.programId === target.id)
    case 'stream': return agreements.filter(item => item.streamId === target.id)
    case 'agreements': {
      const numbers = new Set(target.numbers)
      const matches = agreements.filter(item => numbers.has(item.number))
      for (const number of numbers) {
        const identities = new Set(matches.filter(item => item.number === number)
          .map(item => JSON.stringify([item.contextId, item.connectionId])))
        if (identities.size !== 1) return undefined
      }
      return matches
    }
  }
}

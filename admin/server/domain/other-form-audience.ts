import type { DistributionAudience } from '../../app/domain/otherFormDistribution'

type Agreement = { contextId: string; number: string | null; programId?: string | null; streamId: string }

export function selectOtherFormAudience<T extends Agreement>(agreements: T[], target: DistributionAudience) {
  switch (target.kind) {
    case 'all': return agreements
    case 'program': return agreements.filter(item => item.programId === target.id)
    case 'stream': return agreements.filter(item => item.streamId === target.id)
    case 'records': {
      const ids = new Set(target.contextIds)
      const matches = agreements.filter(item => item.number === null && ids.has(item.contextId))
      return new Set(matches.map(item => item.contextId)).size === ids.size ? matches : undefined
    }
    case 'agreements': {
      const numbers = new Set(target.numbers)
      const identities = new Map<string, string>()
      const matches: T[] = []
      for (const item of agreements) {
        if (item.number === null || !numbers.has(item.number)) continue
        const previous = identities.get(item.number)
        if (previous && previous !== item.contextId) return undefined
        identities.set(item.number, item.contextId)
        matches.push(item)
      }
      return identities.size === numbers.size ? matches : undefined
    }
  }
}

import { ref, watchEffect } from 'vue'
import type { CatalogueEntry } from './opportunityFilters'

export function useOpportunityClock(items: () => { context: Pick<CatalogueEntry['context'], 'opensAt' | 'closesAt'> }[]) {
  const now = ref(Date.now())
  watchEffect(onCleanup => {
    if (!import.meta.client) return
    let next = Infinity
    for (const { context } of items()) {
      for (const time of [Date.parse(context.opensAt ?? ''), Date.parse(context.closesAt ?? '')]) {
        if (time > now.value && time < next) next = time
      }
    }
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => { now.value = Date.now() }, Math.min(next - Date.now(), 2147483647))
    onCleanup(() => clearTimeout(timer))
  })
  return now
}

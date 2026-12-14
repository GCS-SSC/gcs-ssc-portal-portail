import { onScopeDispose, ref, watch } from 'vue'

type DraftStart = {
  allocate: () => Promise<string>
  save: (id: string) => Promise<unknown>
  conflict: (error: unknown) => boolean
  recover: (id: string) => Promise<unknown>
  open: (id: string) => Promise<unknown>
}

export function useDraftStart(identity: () => string) {
  const starting = ref(false)
  const startError = ref<unknown>()
  let startId = ''
  let generation = 0

  function reset() {
    generation++
    startId = ''
    starting.value = false
    startError.value = undefined
  }

  watch(identity, reset, { flush: 'sync' })
  onScopeDispose(reset)

  async function runStart(actions: DraftStart) {
    if (starting.value) return
    const current = generation
    starting.value = true
    startError.value = undefined
    try {
      const id = startId || await actions.allocate()
      if (current !== generation) return
      startId = id
      try {
        await actions.save(id)
      } catch (error) {
        if (current !== generation) return
        if (!actions.conflict(error)) throw error
        await actions.recover(id)
      }
      if (current === generation) await actions.open(id)
    } catch (error) {
      if (current === generation) startError.value = error
    } finally {
      if (current === generation) starting.value = false
    }
  }

  return { starting, startError, runStart }
}

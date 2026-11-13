import { onMounted } from 'vue'
import { createPortalStore } from '../state/portal'

let portal: ReturnType<typeof createPortalStore> | undefined

export function usePortal() {
  portal ??= createPortalStore()
  const store = portal
  onMounted(() => store.initialize())
  return store
}

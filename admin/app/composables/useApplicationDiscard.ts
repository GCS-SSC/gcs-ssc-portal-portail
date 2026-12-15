import { canonicalPagePath } from '../../../shared/page-locales'
import type { LocationQuery } from 'vue-router'

export function useApplicationDiscard(dirty: Ref<boolean>, busy: Ref<boolean>, options?: {
  sameDraft?: (to: LocationQuery, from: LocationQuery) => boolean
  onLeave?: () => void
}) {
  const dialog = useTemplateRef<HTMLDialogElement>('discardDialog')
  let decide: ((answer: boolean) => void) | undefined
  function guard(changed = dirty.value) {
    if (busy.value || decide) return false
    if (!changed) return true
    if (!dialog.value) return false
    return new Promise<boolean>(resolve => {
      decide = resolve
      dialog.value?.showModal()
    })
  }
  function resolveDiscard(answer: boolean) {
    dialog.value?.close()
    decide?.(answer)
    decide = undefined
  }
  function beforeUnload(event: BeforeUnloadEvent) {
    if (dirty.value || busy.value) {
      event.preventDefault()
      event.returnValue = ''
    }
  }
  function sameDraft(to: LocationQuery, from: LocationQuery) {
    return options?.sameDraft?.(to, from) ?? (JSON.stringify(to) === JSON.stringify(from))
  }
  const unregister = useRouter().beforeEach(async (to, from) => {
    if (canonicalPagePath(to.path) === canonicalPagePath(from.path) && sameDraft(to.query, from.query)) return true
    if (!await guard()) return false
    options?.onLeave?.()
    return true
  })
  onMounted(() => window.addEventListener('beforeunload', beforeUnload))
  onBeforeUnmount(() => {
    unregister()
    window.removeEventListener('beforeunload', beforeUnload)
    decide?.(false)
  })
  return { guard, resolveDiscard }
}

import { canonicalPagePath } from '../../../shared/page-locales'

export function useApplicationDiscard(dirty: Ref<boolean>, busy: Ref<boolean>) {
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
  onBeforeRouteLeave((to, from) => canonicalPagePath(to.path) === canonicalPagePath(from.path)
    && JSON.stringify(to.query) === JSON.stringify(from.query) ? true : guard())
  onBeforeRouteUpdate((to, from) => JSON.stringify(to.query) === JSON.stringify(from.query) ? true : guard())
  onMounted(() => window.addEventListener('beforeunload', beforeUnload))
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', beforeUnload)
    decide?.(false)
  })
  return { guard, resolveDiscard }
}

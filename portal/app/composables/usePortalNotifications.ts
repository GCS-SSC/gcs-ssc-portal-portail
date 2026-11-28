import { notifications } from '~/fixtures/notifications'

export function usePortalNotifications() {
  const resolved = useState<Record<string, string>>('portal-resolved-notifications', () => ({}))
  const pending = computed(() => notifications.filter(item => !resolved.value[item.id]))

  function resolve(id: string) {
    if (notifications.some(item => item.id === id)) resolved.value = { ...resolved.value, [id]: new Date().toISOString() }
  }

  function resetNotifications() {
    resolved.value = {}
  }

  return { pending, resolved: readonly(resolved), resolve, resetNotifications }
}

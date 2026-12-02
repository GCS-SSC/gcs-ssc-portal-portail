export function useAdminAction() {
  const busy = ref(false)
  const failure = ref<ReturnType<typeof adminFailure>>()

  async function run<T>(operation: () => Promise<T>) {
    if (busy.value) return
    busy.value = true
    failure.value = undefined
    try {
      return await operation()
    } catch (error) {
      failure.value = adminFailure(error)
    } finally {
      busy.value = false
    }
  }

  return { busy, failure, run }
}

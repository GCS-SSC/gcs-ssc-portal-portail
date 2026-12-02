import type { ZodType } from 'zod'

export function useApplicantResource<T>(url: MaybeRefOrGetter<string | undefined>, schema: ZodType<T>) {
  const data = shallowRef<T>()
  const status = ref<'loading' | 'ready' | 'unavailable' | 'error'>('loading')
  let controller: AbortController | undefined

  async function load() {
    controller?.abort()
    const endpoint = toValue(url)
    if (!endpoint) {
      data.value = undefined
      status.value = 'loading'
      return
    }
    const request = new AbortController()
    controller = request
    status.value = 'loading'
    try {
      const response = await $fetch<unknown>(endpoint, { signal: request.signal })
      if (request.signal.aborted) return
      data.value = schema.parse(response)
      status.value = 'ready'
    } catch (error) {
      if (request.signal.aborted) return
      data.value = undefined
      status.value = error instanceof Error && 'statusCode' in error && [403, 404].some(code => code === error.statusCode)
        ? 'unavailable' : 'error'
    }
  }

  onMounted(load)
  watch(() => toValue(url), () => {
    data.value = undefined
    void load()
  })
  onScopeDispose(() => controller?.abort())
  return { data, status, load }
}

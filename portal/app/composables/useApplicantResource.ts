import { readApiError } from 'gcs-common-api-errors'
import type { ZodType } from 'zod'

export function useApplicantResource<T>(url: MaybeRefOrGetter<string | undefined>, schema: ZodType<T>) {
  const data = shallowRef<T>()
  const responseStatus = ref<number>()
  const status = ref<'loading' | 'ready' | 'unavailable' | 'error'>('loading')
  let controller: AbortController | undefined

  async function load() {
    controller?.abort()
    responseStatus.value = undefined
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
      const { status: requestStatus } = readApiError(error)
      responseStatus.value = requestStatus
      status.value = requestStatus === 403 || requestStatus === 404
        ? 'unavailable' : 'error'
    }
  }

  onMounted(load)
  watch(() => toValue(url), () => {
    data.value = undefined
    void load()
  })
  onScopeDispose(() => controller?.abort())
  return { data, status, responseStatus, load }
}

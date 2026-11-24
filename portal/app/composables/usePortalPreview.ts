import type { PagePreview } from '~/preview/options'

declare module 'vue-router' {
  interface RouteMeta {
    designPreview?: PagePreview
  }
}

declare module '#app' {
  interface PageMeta {
    designPreview?: PagePreview
  }
}

export function usePortalPreview() {
  const route = useRoute()
  const router = useRouter()
  const config = computed(() => route.matched.at(-1)?.meta.designPreview)
  const options = computed(() => config.value?.options ?? [])
  const selected = computed(() => options.value.find(option => option.id === route.query.preview))
  const active = computed(() => selected.value ?? options.value[0])

  function select(id: string) {
    if (!options.value.some(option => option.id === id)) return
    const query = { ...route.query }
    for (const key of config.value?.resetQuery ?? []) delete query[key]
    return router.replace({
      path: route.path,
      query: { ...query, preview: id === options.value[0]?.id ? undefined : id },
      hash: route.hash
    })
  }

  return { options, selected, active, select }
}

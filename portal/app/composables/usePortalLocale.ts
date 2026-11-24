export function usePortalLocale() {
  const route = useRoute()
  const locale = computed(() => route.query.lang === 'fr' ? 'fr' : 'en')
  const alternate = computed(() => ({
    path: route.path,
    query: { ...route.query, lang: locale.value === 'fr' ? 'en' : 'fr' },
    hash: route.hash
  }))

  function portalPath(path: string, query: Record<string, string> = {}) {
    return { path, query: { ...query, lang: locale.value === 'fr' ? 'fr' : undefined } }
  }

  return { locale, alternate, portalPath }
}

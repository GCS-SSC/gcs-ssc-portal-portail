import { encodeRecordPath, encodeRecordQuery } from '@gcs-ssc-portal-portail/record-ids'

export function usePortalLocale() {
  const route = useRoute()
  const locale = computed(() => route.query.lang === 'fr' ? 'fr' : 'en')
  const alternate = computed(() => ({
    path: route.path,
    query: { ...route.query, lang: locale.value === 'fr' ? 'en' : 'fr' },
    hash: route.hash
  }))

  function portalPath(path: string, query: Record<string, string> = {}) {
    return { path: encodeRecordPath(path), query: { ...encodeRecordQuery(query), lang: locale.value === 'fr' ? 'fr' : undefined } }
  }

  const t = (en: string, fr: string) => locale.value === 'fr' ? fr : en

  return { locale, alternate, portalPath, t }
}

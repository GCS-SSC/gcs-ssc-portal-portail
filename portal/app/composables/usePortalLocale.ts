import { canonicalPagePath, localizedPagePath, pageLocale } from '../../../shared/page-locales'
import { encodeRecordPath, encodeRecordQuery } from '@gcs-ssc-portal-portail/record-ids'

export function usePortalLocale() {
  const route = useRoute()
  const locale = computed(() => pageLocale(route.path))
  const alternate = computed(() => ({
    path: localizedPagePath(route.path, locale.value === 'fr' ? 'en' : 'fr'),
    query: { ...route.query, lang: undefined },
    hash: route.hash
  }))

  function portalPath(path: string, query: Record<string, string> = {}) {
    const canonical = canonicalPagePath(path)
    return { path: localizedPagePath(encodeRecordPath(canonical), locale.value), query: encodeRecordQuery(query, canonical) }
  }

  const t = (en: string, fr: string) => locale.value === 'fr' ? fr : en

  return { locale, alternate, portalPath, t }
}

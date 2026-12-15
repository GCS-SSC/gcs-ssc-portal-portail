import { pageLocale } from '../../../shared/page-locales'
import { browserPathFor, common, localePathFor } from '~/locales/common'
import type { CommonKey, Locale } from '~/locales/common'

export function useLocale() {
  const router = useRouter()
  const locale = computed<Locale>(() => pageLocale(router.currentRoute.value.path))
  const localePath = (path: string) => localePathFor(path, locale.value)
  const browserPath = (path: string, nextLocale: Locale = locale.value) => browserPathFor(path, nextLocale)
  const t = (key: CommonKey) => common[locale.value][key]
  return { locale, localePath, browserPath, t }
}

import { pageLocale } from '../../../shared/page-locales'
import { common, localePathFor } from '~/locales/common'
import type { CommonKey, Locale } from '~/locales/common'

export function useLocale() {
  const router = useRouter()
  const locale = computed<Locale>(() => pageLocale(router.currentRoute.value.path))
  const localePath = (path: string, nextLocale: Locale = locale.value) => localePathFor(path, nextLocale)
  const t = (key: CommonKey) => common[locale.value][key]
  const setLocale = (nextLocale: Locale) => router.replace(localePath(router.currentRoute.value.fullPath, nextLocale))
  return { locale, localePath, setLocale, t }
}

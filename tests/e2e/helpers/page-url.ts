import { localizedPagePath, pageLocale } from '../../../shared/page-locales'
import type { PageLocale } from '../../../shared/page-locales'

export function pageUrl(address: string, language?: PageLocale) {
  const url = new URL(address)
  const requested = url.searchParams.get('lang')
  const locale = language ?? (requested === 'en' || requested === 'fr' ? requested : pageLocale(url.pathname))
  url.pathname = localizedPagePath(url.pathname, locale)
  url.searchParams.delete('lang')
  return url.href
}

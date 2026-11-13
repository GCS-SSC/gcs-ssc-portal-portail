import type { Locale } from '../domain/models'

export function localizedPortalPath(path: string, context: { locale: Locale; organizationId?: string }): string {
  const url = new URL(path, 'https://portal.example')
  const language = url.searchParams.get('lang')
  if (language !== 'en' && language !== 'fr') url.searchParams.set('lang', context.locale)
  if (!url.searchParams.has('organization') && context.organizationId) url.searchParams.set('organization', context.organizationId)
  return `${url.pathname}${url.search}${url.hash}`
}

export function requiresDemoSignIn(path: string): boolean {
  return /^\/(home|agreements|submissions|organizations)(\/|$)/.test(path)
}

export function signInReturnPath(path: string): string {
  return `/?${new URLSearchParams({ next: path })}`
}

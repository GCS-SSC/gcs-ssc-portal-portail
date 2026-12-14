export type PageLocale = 'en' | 'fr'

const frenchSegments = {
  home: 'accueil',
  'organization-overview': 'apercu-organisation',
  workspace: 'espace-de-travail',
  access: 'acces',
  audit: 'journal-audit',
  'access-log': 'journal-des-acces',
  agreements: 'ententes',
  claims: 'reclamations',
  forecasts: 'previsions',
  communications: 'communications',
  revisions: 'revisions',
  'budget-submissions': 'soumissions-budgetaires',
  forms: 'formulaires',
  'form-categories': 'categories-de-formulaires',
  configuration: 'configuration',
  agency: 'organisme',
  funding: 'financement',
  opportunities: 'appels-de-propositions',
  applications: 'demandes',
  apply: 'presenter-une-demande',
  organizations: 'organisations',
  'people-and-profile': 'personnes-et-profil',
  notifications: 'notifications',
}

const french = new Map(Object.entries(frenchSegments))
const english = new Map(Object.entries(frenchSegments).map(([source, translation]) => [translation, source]))

export function pageLocale(path: string): PageLocale {
  return /^\/fr(?:\/|$)/.test(path) ? 'fr' : 'en'
}

function translate(path: string, segments: ReadonlyMap<string, string>) {
  return path.split('/').map(segment => segments.get(segment) ?? segment).join('/')
}

export function canonicalPagePath(path: string) {
  const unprefixed = path.replace(/^\/(?:en|fr)(?=\/|$)/, '') || '/'
  return pageLocale(path) === 'fr' ? translate(unprefixed, english) : unprefixed
}

export function isCanonicalPageSection(path: string) {
  return path === '/' || french.has(path.split('/')[1] ?? '')
}

export function localizedPagePath(path: string, locale: PageLocale) {
  const canonical = canonicalPagePath(path)
  const translated = locale === 'fr' ? translate(canonical, french) : canonical
  return '/' + locale + (translated === '/' ? '' : translated)
}

type PageRoute<T> = { path: string; name?: string; children?: T[] }

export function bilingualPages<T extends PageRoute<T>>(pages: T[]) {
  function localize(routes: T[], locale: PageLocale): T[] {
    for (const { path } of routes) {
      const untranslated = path.split('/').find(segment => segment && !segment.startsWith(':') && !french.has(segment))
      if (untranslated) throw new Error(`Add a French page segment in shared/page-locales.ts for "${untranslated}" in "${path}".`)
    }
    return routes.map(route => ({
      ...route,
      name: route.name && (locale === 'fr' ? route.name + '___fr' : route.name),
      path: route.path.startsWith('/') ? localizedPagePath(route.path, locale)
        : locale === 'fr' ? translate(route.path, french) : route.path,
      children: route.children && localize(route.children, locale),
    }))
  }
  pages.splice(0, pages.length, ...localize(pages, 'en'), ...localize(pages, 'fr'))
}

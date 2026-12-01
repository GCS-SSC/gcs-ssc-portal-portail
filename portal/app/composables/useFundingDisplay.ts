import { applicantTypes, funders, regions } from '~/fixtures/funding'
import type { opportunities } from '~/fixtures/funding'

export function useFundingDisplay() {
  const { locale, portalPath } = usePortalLocale()
  const t = (en: string, fr: string) => locale.value === 'fr' ? fr : en
  const date = (value: string) => new Intl.DateTimeFormat(t('en-CA', 'fr-CA'), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value))
  const money = (value: number) => new Intl.NumberFormat(t('en-CA', 'fr-CA'), { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(value)
  const facts = (item: (typeof opportunities)[number]): [string, string][] => [
    [t('Location', 'Lieu'), item.regions.map(region => regions[region][locale.value]).join(', ')],
    [t('Funding organization', 'Organisme de financement'), funders[item.funder][locale.value]],
    [t('Who can apply', 'Qui peut présenter une demande'), item.applicants.map(type => applicantTypes[type][locale.value]).join(', ')],
    [t('Funding available', 'Financement offert'), t('From', 'De') + ' ' + money(item.minimum) + t(' to ', ' à ') + money(item.maximum)],
    [t('Opening date', 'Date d’ouverture'), date(item.opens)],
    [t('Closing date', 'Date de clôture'), date(item.closes)]
  ]
  const route = useRoute()
  const browseQuery = computed<Record<string, string>>(() => Object.fromEntries(
    ['q', 'applicants', 'regions', 'funders', 'amounts', 'sort'].flatMap(key => {
      const value = route.query[key]
      return typeof value === 'string' && value ? [[key, value]] : []
    })
  ))
  return { locale, portalPath, t, date, facts, browseQuery }
}

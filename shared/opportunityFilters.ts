import type { RouteLocationRaw } from 'vue-router'
import { displayRecordId } from 'portal-portail-record-ids'

type Locale = 'en' | 'fr'
type Option = { id: string; title: Record<Locale, string> }
type Information = { summary?: Record<Locale, string>; applicants?: Option[]; regions?: Option[]; funder?: Option; maximumCents?: number }
type Choice = { value: string; label: string }
export type CatalogueFilter<Item> = { key: string; label: string; values: (item: Item) => Choice[] }

export function opportunityFilters<Item>(locale: Locale, information: (item: Item) => Information | undefined): CatalogueFilter<Item>[] {
  const t = (en: string, fr: string) => locale === 'fr' ? fr : en
  const dollars = new Intl.NumberFormat(locale + '-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 })
  const first = dollars.format(50000)
  const second = dollars.format(100000)
  const bands = [
    { value: 'up-to-50k', ceiling: 5000000, label: t(first + ' or less', first + ' ou moins') },
    { value: '50k-to-100k', ceiling: 10000000, label: t('Over ' + first + ' to ' + second, 'Plus de ' + first + ' jusqu’à ' + second) },
    { value: 'over-100k', ceiling: Infinity, label: t('Over ' + second, 'Plus de ' + second) },
  ]
  const localized = (kind: 'record' | 'agency', options: Option[] = []) =>
    options.map(option => ({ value: displayRecordId(kind, option.id), label: option.title[locale] }))
  return [
    { key: 'applicants', label: t('Who can apply', 'Qui peut présenter une demande'), values: item => localized('record', information(item)?.applicants) },
    { key: 'regions', label: t('Location', 'Lieu'), values: item => localized('record', information(item)?.regions) },
    { key: 'funders', label: t('Funding organization', 'Organisme de financement'), values: item => {
      const funder = information(item)?.funder
      return funder ? localized('agency', [funder]) : []
    } },
    { key: 'amounts', label: t('Maximum funding amount', 'Montant maximal du financement'), values: item => {
      const maximum = information(item)?.maximumCents
      const band = maximum === undefined ? undefined : bands.find(option => maximum <= option.ceiling)
      return band ? [{ value: band.value, label: band.label }] : []
    } },
  ]
}

export function catalogueGroups<Item>(filters: CatalogueFilter<Item>[], items: Item[], selected: (key: string) => string[]) {
  return filters.flatMap(({ key, label, values }) => {
    const options = new Map<string, Choice>()
    for (const item of items) {
      for (const choice of values(item)) options.set(choice.value, choice)
    }
    return options.size ? [{ key, label, values, options: [...options.values()], selected: selected(key).filter(value => options.has(value)) }] : []
  })
}

export function catalogueFacts<Item>(filters: CatalogueFilter<Item>[], item: Item, locale: Locale, maximum?: number) {
  const facts: [string, string][] = []
  for (const { key, label, values } of filters) {
    const choices = values(item)
    if (key === 'amounts' && maximum !== undefined) {
      facts.push([label, new Intl.NumberFormat(locale + '-CA', { style: 'currency', currency: 'CAD' }).format(maximum / 100)])
    } else if (choices.length) facts.push([label, choices.map(choice => choice.label).join(', ')])
  }
  return facts
}

export type CatalogueEntry = {
  id: string
  agencyId: string
  to?: RouteLocationRaw
  reference?: string
  searchReference?: string
  context: {
    title: Record<Locale, string>
    intakePaused?: boolean
    opensAt?: string
    closesAt?: string
    streams?: Option[]
    information?: Information
    program?: Option
    streamId?: string
    streamTitle?: Record<Locale, string>
    agreementNumber?: string
  }
}

export function catalogueSearchValues({ context, searchReference }: CatalogueEntry, facts: [string, string][]) {
  return [
    searchReference, context.title.en, context.title.fr, context.program?.title.en, context.program?.title.fr,
    context.streamTitle?.en, context.streamTitle?.fr, ...context.streams?.flatMap(stream => [stream.title.en, stream.title.fr]) ?? [],
    context.information?.summary?.en, context.information?.summary?.fr, ...facts.map(([, value]) => value),
  ]
}

type Schedule = Pick<CatalogueEntry['context'], 'opensAt' | 'closesAt' | 'intakePaused'>

export function opportunityState({ opensAt, closesAt, intakePaused }: Schedule, now: number) {
  const start = Date.parse(opensAt ?? '')
  const end = Date.parse(closesAt ?? '')
  if (!(start < end) || !Number.isFinite(now)) return 'unavailable'
  if (now >= end) return 'closed'
  if (intakePaused) return 'paused'
  return now < start ? 'scheduled' : 'open'
}

export function isOpportunityOpen(schedule: Schedule, now: number) {
  return opportunityState(schedule, now) === 'open'
}

export function opportunityStatus(state: ReturnType<typeof opportunityState>, locale: Locale) {
  const labels = {
    en: { scheduled: 'Scheduled', paused: 'Applications paused', closed: 'Closed', unavailable: 'Applications unavailable', open: undefined },
    fr: { scheduled: 'Ouverture prévue', paused: 'Réception des demandes suspendue', closed: 'Fermé', unavailable: 'Demandes indisponibles', open: undefined },
  }
  return labels[locale][state]
}

export function opportunityDate(value: string, locale: Locale) {
  const instant = new Date(value)
  return new Intl.DateTimeFormat(locale + '-CA', {
    year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
    second: instant.getUTCSeconds() || instant.getUTCMilliseconds() ? '2-digit' : undefined,
    fractionalSecondDigits: instant.getUTCMilliseconds() ? 3 : undefined,
    timeZone: 'UTC', timeZoneName: 'short',
  }).format(instant)
}

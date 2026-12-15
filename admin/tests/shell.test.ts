import { describe, expect, test } from 'bun:test'
import { readRouteId, routeRecordId } from 'portal-portail-record-ids'
import { bilingualPages, canonicalPagePath, localizedPagePath } from '../../shared/page-locales'
import { isUnavailableFormsRoute } from '../shared/form-navigation'
import { fundingPage } from '../app/composables/useFundingBreadcrumbs'
import { browserPathFor, localePathFor } from '../app/locales/common'

describe('Administration shell boundaries', () => {
  test('retire the agency form list while retaining publication, submissions and form records', () => {
    for (const path of ['/en/forms', '/fr/formulaires', '/en/forms/']) {
      const canonical = canonicalPagePath(path)
      expect(isUnavailableFormsRoute(canonical, {})).toBe(true)
      expect(isUnavailableFormsRoute(canonical, { view: 'library' })).toBe(true)
      expect(isUnavailableFormsRoute(canonical, { view: ['other', 'publish'] })).toBe(true)
      expect(isUnavailableFormsRoute(canonical, { context: 'X-7TA6' })).toBe(false)
      expect(isUnavailableFormsRoute(canonical, { view: 'publish' })).toBe(true)
      expect(isUnavailableFormsRoute(canonical, { view: 'publish', context: 'X-4C6E' })).toBe(false)
      expect(isUnavailableFormsRoute(canonical, { view: 'other' })).toBe(false)
    }
    expect(isUnavailableFormsRoute('/forms/M-DEX6', {})).toBe(false)
    expect(isUnavailableFormsRoute('/funding', {})).toBe(false)
  })
  test('the agency workspace is the parent of the catalogue and funding record detail', () => {
    expect(fundingPage({ agency: 'G-7TA6' })).toBe('workspace')
    expect(fundingPage({ view: 'catalogue', catalogueSearch: 'parks' })).toBe('catalogue')
    expect(fundingPage({ record: 'reference' })).toBe('detail')
    expect(fundingPage({ record: 'reference', view: 'catalogue' })).toBe('detail')
  })
  test('budget links distinguish an omitted or unavailable reference from a malformed selection', () => {
    const record = routeRecordId('record', '1304')
    const reference = routeRecordId('record', '1400')
    const route = { record, section: 'budget' }
    expect(fundingPage(route)).toBe('detail')
    expect(fundingPage({ ...route, budget: reference })).toBe('detail')
    for (const budget of [null, '', '1400', 'R-!', routeRecordId('fiscalYear', '1400'), [reference, reference], [reference, '']]) {
      expect(fundingPage({ ...route, budget })).toBe('invalid')
    }
  })
  test('agency configuration retains the selected agency across languages', () => {
    const agency = routeRecordId('agency', '1301')
    const french = localePathFor('/configuration/agency?agency=1301', 'fr')
    expect(french).toBe('/fr/configuration/organisme?agency=' + agency)
    expect(localePathFor(french, 'en')).toBe('/en/configuration/agency?agency=' + agency)
  })
  test('language changes retain the same record, unrelated query and section', () => {
    const result = localePathFor('/forms/form-local?view=configure&lang=en#q_4', 'fr')
    const url = new URL(result, 'https://admin.example.invalid')
    expect(url.pathname).toBe('/fr/formulaires/' + routeRecordId('form', 'form-local'))
    expect(url.searchParams.get('view')).toBe('configure')
    expect(url.searchParams.has('lang')).toBe(false)
    expect(url.hash).toBe('#q_4')
  })
  test('switching languages retains funding filters and the same section heading anchor', () => {
    const opportunity = '/opportunities?opportunity=1203'
    const stream = '/funding?view=catalogue&stream=1202'
    const sectionAnchor = '#section-local-1'
    const opportunityUrl = new URL(localePathFor(opportunity, 'fr'), 'https://admin.example.invalid')
    expect(readRouteId('opportunity', opportunityUrl.searchParams.get('opportunity'))).toBe('1203')
    const streamUrl = new URL(localePathFor(localePathFor(stream + sectionAnchor, 'fr'), 'en'), 'https://admin.example.invalid')
    expect(readRouteId('stream', streamUrl.searchParams.get('stream'))).toBe('1202')
    expect(streamUrl.pathname).toBe('/en/funding')
    expect(streamUrl.searchParams.has('lang')).toBe(false)
    expect(streamUrl.hash).toBe(sectionAnchor)
  })

  test('existing browser references stay unchanged across languages, including invalid ones', () => {
    const agency = routeRecordId('agency', '1301')
    const wrong = routeRecordId('form', '1301')
    for (const value of ['1301', wrong, agency, agency + '&agency=' + agency]) {
      const query = '?view=keys&agency=' + value + '&filter=a%20b&filter=c#details'
      expect(localePathFor('/en/access' + query, 'fr')).toBe('/fr/acces' + query)
      expect(browserPathFor('/fr/acces' + query, 'en')).toBe('/en/access' + query)
    }
    for (const value of ['1308', 'agency', agency, wrong]) {
      const suffix = '/' + value + '?agency=' + agency + '&context=1304'
      expect(browserPathFor('/en/forms' + suffix, 'fr')).toBe('/fr/formulaires' + suffix)
      expect(localePathFor('/fr/formulaires' + suffix, 'en')).toBe('/en/forms' + suffix)
    }
    expect(localePathFor('/en/funding?record=1304&group=1302', 'fr')).toBe('/fr/financement?record=1304&group=1302')
    expect(localePathFor('/fr/appels-de-propositions?opportunity=1312', 'en')).toBe('/en/opportunities?opportunity=1312')
  })

  test('locale destinations stay within this independent app', () => {
    expect(() => localePathFor('https://portal.example.invalid/forms', 'en')).toThrow()
    expect(() => browserPathFor('//portal.example.invalid/forms', 'fr')).toThrow()
  })
})

test('registers both versions of a page and requires a translation for new sections', () => {
  const pages = [{ name: 'claim', path: '/agreements/:id/claims' }]
  bilingualPages(pages)
  expect(pages).toEqual([
    { name: 'claim', path: '/en/agreements/:id/claims' },
    { name: 'claim___fr', path: '/fr/ententes/:id/reclamations' },
  ])
  expect(canonicalPagePath('/fr/ententes/A-FR4H/reclamations')).toBe('/agreements/A-FR4H/claims')
  expect(localizedPagePath('/fr/ententes/A-FR4H/reclamations', 'en')).toBe('/en/agreements/A-FR4H/claims')
  expect(() => bilingualPages([{ name: 'reports', path: '/reports' }])).toThrow('Add a French page segment')
})

test('language links preserve supplied agency references without repairing raw or repeated values', () => {
  for (const agency of ['1301', 'G-7TA6', 'M-7TA6', 'G-7TA6&agency=G-7TA6']) {
    const query = '?view=edit-agency&agency=' + agency + '#name'
    expect(browserPathFor('/en/access' + query, 'fr')).toBe('/fr/acces' + query)
  }
})

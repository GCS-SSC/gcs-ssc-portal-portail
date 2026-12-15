import { expect, test } from 'bun:test'
import { parseQuery } from 'vue-router'
import { routeRecordId } from 'portal-portail-record-ids'
import { applicationPreviewOrigin, opportunityPath, opportunitySelection } from '../app/domain/opportunityNavigation'
import { browserPathFor } from '../app/locales/common'

const agency = routeRecordId('agency', '12')
const opportunity = routeRecordId('opportunity', '25')
test('localized opportunity links keep repeated filters and pagination through overview and return', () => {
  const query = { agency, q: 'a & b', stream: ['a', 'b'], page: '3' }
  const list = opportunityPath(query)
  expect(browserPathFor(opportunityPath(query, '25'), 'fr')).toBe('/fr/appels-de-propositions?' + new URLSearchParams(list.split('?')[1]) + '&opportunity=' + opportunity)
  expect(opportunityPath({ ...query, opportunity, section: 'listing', task: 'summary', returnTo: 'application', listingTab: '3' })).toBe(list)
  expect(opportunitySelection({ opportunity }).id).toBe('25')
  const path = opportunityPath({ agency, stream: '1307', context: [null, routeRecordId('context', '1304')] }, '25')
  const url = new URL(browserPathFor(path, 'en'), 'https://admin.example.invalid')
  expect(url.searchParams.get('opportunity')).toBe(opportunity)
  expect(url.searchParams.get('stream')).toBe('1307')
  expect(url.searchParams.getAll('context')).toEqual(['', routeRecordId('context', '1304')])
})
test('invalid opportunity references never select a record or silently open the list', () => {
  for (const value of ['25', agency, null, [opportunity, opportunity]]) expect(opportunitySelection({ opportunity: value }).id).toBe('')
  expect(opportunitySelection({}).id).toBeUndefined()
})
test('eligibility retains the application return destination only on that task', () => {
  const query = { agency, opportunity, section: 'application' }
  expect(opportunityPath(query, '25', 'listing', 'eligibility')).toContain('&section=listing&task=eligibility&returnTo=application')
  expect(opportunityPath(query, '25', 'listing', 'summary')).not.toContain('returnTo')
  expect(opportunitySelection({ ...query, section: 'invalid', task: 'summary' }).section).toBe('overview')
})

test('listing preview and application destination have distinct return paths', () => {
  const query = { agency, opportunity, section: 'listing' }
  expect(opportunityPath({ ...query, task: 'destination' }, '25', 'application')).toContain('returnTo=destination')
  expect(opportunityPath({ ...query, task: 'preview' }, '25', 'preview')).toContain('returnTo=listing')
  expect(opportunityPath({ agency, opportunity, tab: 'application' }, '25', 'preview')).toContain('returnTo=overview')
  expect(opportunityPath({ agency, opportunity, section: 'application' }, '25', 'preview')).not.toContain('returnTo')
})

test('overview tabs survive direct entry and separate focused work from catalogue filters', () => {
  const base = { agency, opportunity, stream: ['north', 'south'], page: '2' }
  for (const tab of ['listing', 'application', 'audience', 'activity']) {
    expect(opportunitySelection({ ...base, tab }).tab).toBe(tab)
  }
  for (const tab of [undefined, 'unexpected', ['application', 'listing']]) {
    expect(opportunitySelection({ ...base, tab }).tab).toBe('listing')
  }
  expect(opportunityPath({ ...base, tab: 'listing' })).toBe(opportunityPath(base))
  expect(opportunityPath({ ...base, tab: 'listing' }, '25', 'listing')).not.toContain('tab=')
  for (const [section, tab] of [
    ['listing', 'listing'], ['application', 'application'], ['preview', 'application'],
    ['publish', 'audience'], ['submissions', 'activity'],
  ]) {
    const path = opportunityPath({ ...base, section, task: 'preview', listingTab: '1' }, '25')
    expect(path).toBe(opportunityPath(base, '25') + (tab === 'listing' ? '' : '&tab=' + tab))
    expect(opportunityPath({ ...base, section }, '30')).not.toContain('tab=')
  }
})

test('only the schedule shortcut from Audience returns to that tab', () => {
  const query = { agency, opportunity, tab: 'audience' }
  const path = opportunityPath(query, '25', 'listing', 'opensAt')
  expect(path).toContain('&section=listing&task=opensAt&returnTo=audience')
  const edit = { agency, opportunity, section: 'listing', task: 'opensAt', returnTo: 'audience' }
  expect(opportunityPath(edit, '25')).toContain('&tab=audience')
  expect(opportunityPath({ ...edit, task: 'summary' }, '25')).not.toContain('tab=')
  expect(opportunityPath({ ...query, tab: 'listing' }, '25', 'listing', 'opensAt')).not.toContain('returnTo')
})

test('report paging and receipt identity are independent of catalogue filters and stripped on exit', () => {
  const stream = agency + '.' + routeRecordId('stream', '18')
  const query = { agency, opportunity, page: '3', q: 'meeting', stream, sort: 'name', section: 'submissions' }
  const detail = { ...query, reportPage: '2', submission: routeRecordId('submission', '34') }
  expect(opportunityPath(detail, '25')).toBe(opportunityPath(query, '25'))
  expect(opportunityPath(detail)).toBe(opportunityPath(query))
  expect(opportunityPath(detail, '29', 'submissions')).toBe(opportunityPath(query, '29', 'submissions'))
  const french = browserPathFor('/en/opportunities?' + new URLSearchParams(detail), 'fr')
  expect(new URLSearchParams(french.split('?')[1]).get('stream')).toBe(stream)
  expect(browserPathFor('/en/opportunities?section=submissions&submission=34', 'fr')).toContain('submission=34')
})

test('listing rehearsal restores the selected preview tab and its own return without leaking preview state', () => {
  const filters = { agency, q: 'libraries & schools', stream: ['one', 'two'], page: '3', sort: 'name' }
  const listing = { ...filters, opportunity, section: 'listing', task: 'preview' }
  for (const origin of ['review', 'listing']) {
    const preview = origin === 'review' ? { ...listing, returnTo: 'review' } : listing
    for (const listingTab of ['0', '1', '2', '3', '4', '5']) {
      const path = opportunityPath({ ...preview, listingTab }, '25', 'preview')
      const rehearsal = parseQuery(browserPathFor(path, 'fr').split('?')[1] ?? '')
      expect(rehearsal).toEqual({ ...filters, opportunity, section: 'preview', returnTo: origin, listingTab })
      expect(applicationPreviewOrigin(rehearsal)).toBe('listing')
      const restored = opportunityPath(rehearsal, '25', 'listing', 'preview')
      expect(parseQuery(restored.split('?')[1] ?? '')).toEqual({ ...preview, listingTab })
      expect(opportunityPath(rehearsal)).toBe(opportunityPath(filters))
      expect(opportunityPath(rehearsal, '25', 'listing', 'review')).toBe(opportunityPath(filters, '25', 'listing', 'review'))
    }
  }
})

test('ignore malformed or unrelated listing preview state', () => {
  const listing = { agency, opportunity, section: 'listing', task: 'preview' }
  for (const listingTab of [null, '04', '6', ['1', '4']]) {
    expect(opportunityPath({ ...listing, listingTab }, '25', 'preview')).not.toContain('listingTab')
  }
  const preview = { ...listing, listingTab: '4', returnTo: 'review' }
  expect(applicationPreviewOrigin(preview)).toBe('application')
  expect(applicationPreviewOrigin({ section: 'preview', returnTo: 'overview' })).toBe('overview')
  expect(applicationPreviewOrigin({ section: 'preview', returnTo: ['review', 'listing'] })).toBe('application')
  expect(opportunityPath(preview, '26', 'preview')).toBe(opportunityPath({ agency }, '26', 'preview'))
  expect(opportunityPath({ ...preview, section: 'application' }, '25', 'preview')).toBe(opportunityPath({ agency }, '25', 'preview'))
  expect(opportunityPath({ ...preview, section: 'preview', returnTo: ['review', 'listing'] }, '25', 'listing', 'preview'))
    .toBe(opportunityPath({ agency }, '25', 'listing', 'preview'))
})

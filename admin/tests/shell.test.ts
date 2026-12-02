import { describe, expect, test } from 'bun:test'
import { readRouteId, routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { localePathFor } from '../app/locales/common'
import { ADMIN_DEMO_STORAGE_KEYS, clearAdminDemoStorage } from '../app/composables/useAdminDemo'

describe('Administration shell boundaries', () => {
  test('language changes retain the same record, unrelated query and section', () => {
    const result = localePathFor('/forms/form-local?view=configure&lang=en#q_4', 'fr')
    const url = new URL(result, 'https://admin.example.invalid')
    expect(url.pathname).toBe('/forms/' + routeRecordId('form', 'form-local'))
    expect(url.searchParams.get('view')).toBe('configure')
    expect(url.searchParams.get('lang')).toBe('fr')
    expect(url.hash).toBe('#q_4')
  })
  test('switching languages retains funding filters and the same section heading anchor', () => {
    const opportunity = '/forms?opportunity=1203'
    const stream = '/forms?stream=1202'
    const sectionAnchor = '#section-local-1'
    const opportunityUrl = new URL(localePathFor(opportunity, 'fr'), 'https://admin.example.invalid')
    expect(readRouteId('opportunity', opportunityUrl.searchParams.get('opportunity'))).toBe('1203')
    const streamUrl = new URL(localePathFor(localePathFor(stream + sectionAnchor, 'fr'), 'en'), 'https://admin.example.invalid')
    expect(readRouteId('stream', streamUrl.searchParams.get('stream'))).toBe('1202')
    expect(streamUrl.searchParams.get('lang')).toBe('en')
    expect(streamUrl.hash).toBe(sectionAnchor)
  })

  test('locale destinations stay within this independent app', () => {
    expect(() => localePathFor('https://portal.example.invalid/forms', 'en')).toThrow()
  })
  test('reset removes only Administration-owned keys', () => {
    const entries = new Map(Object.values(ADMIN_DEMO_STORAGE_KEYS).map(key => [key, 'demo']))
    entries.set('unrelated', 'keep')
    expect(clearAdminDemoStorage({ removeItem: key => { entries.delete(key) } })).toEqual({ kind: 'complete' })
    expect([...entries]).toEqual([['unrelated', 'keep']])
  })
  test('a blocked key does not prevent attempting the other owned key', () => {
    const attempts: string[] = []
    const result = clearAdminDemoStorage({ removeItem: key => { attempts.push(key); if (key === ADMIN_DEMO_STORAGE_KEYS.forms) throw new Error('denied') } })
    expect(result).toEqual({ kind: 'temporary' })
    expect(attempts).toEqual(Object.values(ADMIN_DEMO_STORAGE_KEYS))
  })
})

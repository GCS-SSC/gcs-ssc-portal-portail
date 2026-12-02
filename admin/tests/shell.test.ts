import { describe, expect, test } from 'bun:test'
import { localePathFor } from '../app/locales/common'
import { ADMIN_DEMO_STORAGE_KEYS, clearAdminDemoStorage } from '../app/composables/useAdminDemo'

describe('Administration shell boundaries', () => {
  test('language changes retain the same record, unrelated query and section', () => {
    const result = localePathFor('/forms/form-local?view=configure&lang=en#q_4', 'fr')
    const url = new URL(result, 'https://admin.example.invalid')
    expect(url.pathname).toBe('/forms/form-local')
    expect(url.searchParams.get('view')).toBe('configure')
    expect(url.searchParams.get('lang')).toBe('fr')
    expect(url.hash).toBe('#q_4')
  })
  test('switching languages retains funding filters and the same section heading anchor', () => {
    const opportunity = '/forms?opportunity=GCS-041-opportunity'
    const stream = '/forms?stream=GCS-041-stream'
    const sectionAnchor = '#section-local-1'
    expect(localePathFor(opportunity, 'fr')).toBe(`${opportunity}&lang=fr`)
    expect(localePathFor(localePathFor(stream + sectionAnchor, 'fr'), 'en')).toBe(`${stream}&lang=en${sectionAnchor}`)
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

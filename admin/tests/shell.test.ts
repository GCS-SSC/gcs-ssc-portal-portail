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
  test('locale destinations stay within this independent app', () => {
    expect(() => localePathFor('https://portal.example.invalid/forms', 'en')).toThrow()
  })
  test('reset removes only the two Administration-owned keys', () => {
    const entries = new Map([[ADMIN_DEMO_STORAGE_KEYS.forms, 'forms'], [ADMIN_DEMO_STORAGE_KEYS.organizations, 'links'], ['unrelated', 'keep']])
    expect(clearAdminDemoStorage({ removeItem: key => { entries.delete(key) } })).toEqual({ kind: 'complete' })
    expect([...entries]).toEqual([['unrelated', 'keep']])
  })
  test('a blocked key does not prevent attempting the other owned key', () => {
    const attempts: string[] = []
    const result = clearAdminDemoStorage({ removeItem: key => { attempts.push(key); if (key === ADMIN_DEMO_STORAGE_KEYS.forms) throw new Error('denied') } })
    expect(result).toEqual({ kind: 'temporary' })
    expect(attempts).toEqual([ADMIN_DEMO_STORAGE_KEYS.forms, ADMIN_DEMO_STORAGE_KEYS.organizations])
  })
})

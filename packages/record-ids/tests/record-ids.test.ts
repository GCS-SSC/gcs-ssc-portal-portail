import { expect, test } from 'bun:test'
import { displayRecordId, encodeRecordPath, encodeRecordQuery, readRouteId, routeRecordId } from '../index'

test('starts numeric Sqids at five characters and grows without collisions', () => {
  const claim = displayRecordId('claim', 1)
  const forecast = displayRecordId('forecast', 1)
  expect(claim).toMatch(/^C-[ACDEFHJKMNPQRTUVWXY34679]{5}$/)
  expect(forecast).toBe('F-' + claim.slice(2))
  expect(readRouteId('claim', forecast)).toBe('')
  expect(readRouteId('forecast', forecast)).toBe('1')
  expect(displayRecordId('claim', Number.MAX_SAFE_INTEGER).length).toBeGreaterThan(claim.length)
  expect(readRouteId('claim', displayRecordId('claim', Number.MAX_SAFE_INTEGER))).toBe(String(Number.MAX_SAFE_INTEGER))
})

test('encodes existing textual and numeric keys reversibly under their entity prefix', () => {
  const identifiers = ['0', '001', 'demo-agreement', 'a1fde999-6fe9-49bf-b7a2-dfd9c533356e',
    '9007199254740993', 'A\u0000B', 'Québec-123', 'x'.repeat(128)]
  const displays = identifiers.map(id => displayRecordId('agreement', id))
  expect(new Set(displays).size).toBe(identifiers.length)
  expect(displays.every(value => /^A-[ACDEFHJKMNPQRTUVWXY34679]{5,}$/.test(value))).toBe(true)
  identifiers.forEach((id, index) => {
    expect(routeRecordId('agreement', id)).toBe(displays[index])
    expect(readRouteId('agreement', routeRecordId('agreement', id))).toBe(id)
  })
  expect(displayRecordId('claim', 42)).toBe(displayRecordId('claim', '42'))
})

test('encodes scoped browser paths and matches displayed ID values', () => {
  const encoded = `/agreements/${routeRecordId('agreement', 'agreement-1')}/forms/${routeRecordId('form', 'form-2')}`
  expect(encodeRecordPath('/agreements/agreement-1/forms/form-2')).toBe(encoded)
  expect(encodeRecordPath(encoded)).toBe(encoded)
  expect(encodeRecordQuery({ section: 'section-id' }, '/forms')).toEqual({ section: routeRecordId('section', 'section-id') })
  expect(encodeRecordQuery({ section: 'communications' }, '/agreements')).toEqual({ section: 'communications' })
  expect(encodeRecordPath('/funding/applications')).toBe('/funding/applications')
  expect(encodeRecordPath('/agreements/%')).toBe('/agreements/%')
  expect(encodeRecordPath('/funding/' + encodeURIComponent('Québec'))).toBe('/funding/' + routeRecordId('opportunity', 'Québec'))
  expect(encodeRecordQuery({ organization: 'org', draft: 'draft', lang: 'fr', revision: '1', mode: null }))
    .toEqual({ organization: routeRecordId('organization', 'org'), draft: routeRecordId('draft', 'draft'), lang: 'fr', revision: '1', mode: null })
})

test('rejects retired, mismatched and malformed browser identifiers', () => {
  for (const invalid of ['demo-agreement', '~XFDUTQ7W', 'A-', 'A-0O1IL', 'A-AC', 'A-' + 'A'.repeat(1537)]) {
    expect(readRouteId('agreement', invalid)).toBe('')
  }
  expect(readRouteId('agreement', undefined)).toBeUndefined()
  expect(routeRecordId('agreement', '')).toBe('')
})

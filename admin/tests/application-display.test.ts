import { expect, test } from 'bun:test'
import { applicationSetup } from '../app/domain/applicationSetup'
import { currentSetup } from '../server/domain/application-release'
import { displaySetup } from '../server/domain/application-store'

test('setup responses resolve only referenced staff and preserve stored replay identity', async () => {
  const stored = currentSetup({ ...currentSetup(), updatedBy: 'editor-id', publishedBy: 'publisher-id', acknowledgedBy: 'other-id' })
  const response = await displaySetup(stored, async ids => {
    expect(ids).toEqual(['editor-id', 'publisher-id'])
    return [{ id: 'publisher-id', name: 'Pat Publisher' }, { id: 'editor-id', name: 'Eli Editor' }]
  })
  expect(applicationSetup.parse(response)).toEqual({
    ...currentSetup(), updatedByName: 'Eli Editor', publishedByName: 'Pat Publisher',
  })
  expect(JSON.stringify(response)).not.toContain('-id')
  expect(stored.updatedBy).toBe('editor-id')
})

test('missing staff leave dates without raw IDs and empty setups skip lookup', async () => {
  const empty = currentSetup()
  expect(await displaySetup(empty, () => { throw new Error('unexpected lookup') })).toEqual(empty)
  const updatedAt = '2026-01-01T00:00:00.000Z'
  expect(await displaySetup({ ...empty, updatedAt, updatedBy: 'gone' }, async () => []))
    .toEqual({ ...empty, updatedAt })
})

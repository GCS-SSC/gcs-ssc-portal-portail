import { expect, test } from 'bun:test'
import { publicationOrigin } from '../server/domain/publication-origin'

const first = { id: '11', actor_id: '12', request_id: '7cf05556-5bb7-4fce-ac60-f2e1169b7822', occurred_at: '2026-09-01T12:00:00Z' }
const second = { ...first, id: '22', occurred_at: '2026-09-01T12:00:01Z' }

test('one original request identifies a direct publication or a whole distribution', () => {
  const origin = { actorId: first.actor_id, requestId: first.request_id, occurredAt: first.occurred_at }
  expect(publicationOrigin([first], 1)).toEqual(origin)
  expect(publicationOrigin([first, second], 2)).toEqual(origin)
})

test('incomplete, ambiguous and mixed publisher evidence cannot identify an original staff action', () => {
  expect(publicationOrigin([], 0)).toBeUndefined()
  expect(publicationOrigin([first], 2)).toBeUndefined()
  expect(publicationOrigin([first, first], 2)).toBeUndefined()
  expect(publicationOrigin([{ ...first, actor_id: null }], 1)).toBeUndefined()
  expect(publicationOrigin([{ ...first, request_id: null }], 1)).toBeUndefined()
  expect(publicationOrigin([first, { ...second, actor_id: '13' }], 2)).toBeUndefined()
  expect(publicationOrigin([first, { ...second, request_id: '45451389-2e81-4e32-a2b9-7024ee09da2a' }], 2)).toBeUndefined()
})

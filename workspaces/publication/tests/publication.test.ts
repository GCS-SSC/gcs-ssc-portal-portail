import { expect, test } from 'bun:test'
import { hashPublicationDefinition, planPublication } from '../index'

test('matches the host hash and treats object order as irrelevant', () => {
  const first = { z: [2, { b: true, a: null }], a: 'a' }
  const reordered = { a: 'a', z: [2, { a: null, b: true }] }
  expect(hashPublicationDefinition(first)).toBe('9c196831db42ed8851ab05e8190a05bdbb6217b73a4197f4a36f2ca5cf2051bf')
  expect(hashPublicationDefinition(reordered)).toBe(hashPublicationDefinition(first))
  expect(hashPublicationDefinition({ ...first, z: [...first.z].reverse() })).not.toBe(hashPublicationDefinition(first))
})

test('publishes a detached first version and reuses an identical head', () => {
  const source = { form: { questions: ['Name'] }, required: false }
  const first = planPublication({ state: 'draft' }, source)
  expect(first.kind).toBe('append')
  if (first.kind !== 'append') throw new Error('Expected first version')
  expect(first.version).toBe(1)
  expect(planPublication({ state: 'published', version: 1, hash: first.hash }, source))
    .toEqual({ kind: 'reuse', version: 1 })
  source.form.questions.push('Address')
  expect(first.definition).toEqual({ form: { questions: ['Name'] }, required: false })
})

test('a policy change creates a version and retirement blocks publishing', () => {
  const previous = { form: 'registration', required: false }
  const changed = { ...previous, required: true }
  expect(planPublication({ state: 'published', version: 7, hash: hashPublicationDefinition(previous) }, changed))
    .toEqual({ kind: 'append', version: 8, definition: changed, hash: hashPublicationDefinition(changed) })
  expect(planPublication({ state: 'retired' }, changed)).toEqual({ kind: 'retired' })
})

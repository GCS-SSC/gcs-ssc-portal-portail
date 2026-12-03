import { expect, test } from 'bun:test'
import { otherForm, runLimitReached } from '../server/domain/publication'

test('a limited form closes on the configured active run, including a single-run form', () => {
  expect(runLimitReached(1, 0)).toBe(false)
  expect(runLimitReached(1, 1)).toBe(true)
  expect(runLimitReached(3, 2)).toBe(false)
  expect(runLimitReached(3, 3)).toBe(true)
  expect(runLimitReached(3, 4)).toBe(true)
})

test('unlimited and ordinary agreement forms stay available', () => {
  expect(runLimitReached(null, 100)).toBe(false)
  expect(runLimitReached(undefined, 100)).toBe(false)
})

test('publication metadata requires unlimited or a positive whole-number limit', () => {
  for (const maxRuns of [null, 1, 2, 2147483647]) {
    expect(otherForm.safeParse({ maxRuns }).success).toBe(true)
  }
  for (const maxRuns of [undefined, 0, -1, 1.5, 2147483648, '2']) {
    expect(otherForm.safeParse({ maxRuns }).success).toBe(false)
  }
})

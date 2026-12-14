import { expect, test } from 'bun:test'
import { effectScope, ref } from 'vue'
import { useDraftStart } from '../app/composables/useDraftStart'

function setup() {
  const scope = effectScope()
  const organization = ref('first')
  const state = scope.run(() => useDraftStart(() => organization.value))
  if (!state) throw new Error('Missing scope')
  const calls: string[] = []
  const actions = {
    allocate: async () => '1',
    save: async (id: string) => { calls.push('save ' + id) },
    conflict: (error: unknown) => error === 409,
    recover: async (id: string) => { calls.push('recover ' + id) },
    open: async (id: string) => { calls.push('open ' + id) },
  }
  return { scope, organization, calls, actions, ...state }
}

test('unmount during allocation prevents the first save', async () => {
  const { scope, calls, actions, runStart } = setup()
  const allocation = Promise.withResolvers<string>()
  const pending = runStart({ ...actions, allocate: () => allocation.promise })
  scope.stop()
  allocation.resolve('1')
  await pending
  expect(calls).toEqual([])
})

for (const outcome of ['saved', 'conflict', 'denied']) {
  test('organization switch ignores a delayed save when ' + outcome, async () => {
    const { scope, organization, calls, actions, runStart, starting, startError } = setup()
    const save = Promise.withResolvers<void>()
    const pending = runStart({ ...actions, save: () => save.promise })
    await Promise.resolve()
    organization.value = 'second'
    const allocation = Promise.withResolvers<string>()
    const next = runStart({ ...actions, allocate: () => allocation.promise })
    if (outcome === 'saved') save.resolve()
    else save.reject(outcome === 'conflict' ? 409 : 403)
    await pending
    expect(calls).toEqual([])
    expect(startError.value).toBeUndefined()
    expect(starting.value).toBe(true)
    allocation.resolve('2')
    await next
    expect(calls).toEqual(['save 2', 'open 2'])
    scope.stop()
  })
}

test('retry reuses the allocated ID and opens the recovered draft', async () => {
  const { scope, calls, actions, runStart, startError } = setup()
  await runStart({ ...actions, save: async () => { throw 403 } })
  expect(startError.value).toBe(403)
  await runStart({ ...actions, allocate: async () => '2', save: async () => { throw 409 } })
  expect(startError.value).toBeUndefined()
  expect(calls).toEqual(['recover 1', 'open 1'])
  scope.stop()
})

test('leaving during conflict recovery prevents navigation even after returning', async () => {
  const { scope, organization, calls, actions, runStart } = setup()
  const reading = Promise.withResolvers<void>()
  const response = Promise.withResolvers<void>()
  const pending = runStart({
    ...actions,
    save: async () => { throw 409 },
    recover: () => {
      reading.resolve()
      return response.promise
    },
  })
  await reading.promise
  organization.value = 'second'
  organization.value = 'first'
  response.resolve()
  await pending
  expect(calls).toEqual([])
  scope.stop()
})

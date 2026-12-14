import { expect, test } from 'bun:test'
import { ref } from 'vue'
import { audienceForms, previewLanguage, readOpportunity } from '../app/domain/opportunityWorkspace'
import { activity } from './fixtures/forms'

test('a failed detail read leaves the previous snapshot intact and retry publishes once', async () => {
  const updates: unknown[] = []
  const items = [{ id: '4' }]
  const read = (details: () => Promise<number>) => readOpportunity('4', Promise.resolve(2), Promise.resolve(items), details, value => updates.push(value))
  await expect(read(async () => { throw new Error('offline') })).rejects.toThrow('offline')
  expect(updates).toEqual([])
  await read(async () => 3)
  expect(updates).toEqual([{ catalogue: 2, items, details: 3 }])
  await readOpportunity('5', Promise.resolve(4), Promise.resolve(items), async () => 5, value => updates.push(value))
  expect(updates.at(-1)).toEqual({ catalogue: 4, items })
})

test('preview choice survives section changes and resets on leaving the opportunity', () => {
  const selection = ref({ id: '1', section: 'listing' })
  const language = previewLanguage(() => 'en', () => selection.value.id)
  language.value = 'fr'
  selection.value = { id: '1', section: 'preview' }
  expect(language.value).toBe('fr')
  selection.value = { id: '1', section: 'listing' }
  expect(language.value).toBe('fr')
  selection.value.id = '2'
  expect(language.value).toBe('en')
})

test('audience review labels the pinned questionnaire even after a library update', () => {
  const pin = { formId: '5', revision: 1 }
  const rows = audienceForms([pin], {
    forms: [{ ...pin, revision: 2, definition: { ...activity, title: { en: 'New', fr: 'Nouveau' } } }],
    pinnedForms: [{ ...pin, definition: activity }], publications: [],
  })
  expect(rows).toEqual([{ ...pin, title: activity.title }])
})

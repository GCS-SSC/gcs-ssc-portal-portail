import { inject, ref, watch } from 'vue'
import type { Locale } from '../locales/common'
import type { InjectionKey, Ref } from 'vue'
import { resolveQuestionnaires } from './applicationBuilder'

export const previewKey: InjectionKey<Ref<Locale>> = Symbol('opportunity preview language')

export function usePreviewLanguage() {
  const language = inject(previewKey)
  if (!language) throw new Error('Missing opportunity preview language')
  return language
}

export function previewLanguage(locale: () => Locale, identity: () => string | undefined) {
  const language = ref(locale())
  watch(identity, () => { language.value = locale() }, { flush: 'sync' })
  return language
}

export function audienceForms(...[pins, records]: Parameters<typeof resolveQuestionnaires>) {
  const forms = resolveQuestionnaires(pins, records)
  return pins.map((pin, index) => ({ ...pin, title: forms[index]?.definition.title }))
}

export async function readOpportunity<C, T extends { id: string }, D>(
  id: string | undefined, catalogue: Promise<C>, entries: Promise<T[]>, details: (key: string) => Promise<D>,
  publish: (snapshot: { catalogue: C; items: T[]; details?: D }) => void,
) {
  const [data, items] = await Promise.all([catalogue, entries])
  const snapshot = { catalogue: data, items }
  if (id && items.some(item => item.id === id)) publish({ ...snapshot, details: await details(id) })
  else publish(snapshot)
}

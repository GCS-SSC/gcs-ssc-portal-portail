<script setup lang="ts">
import { toRaw } from 'vue'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'

const props = defineProps<{ definition: SurveyDefinition; locale: 'en' | 'fr' }>()
const emit = defineEmits<{ 'update:definition': [SurveyDefinition] }>()
type Settings = NonNullable<SurveyDefinition['designer']>
type Message = 'intro' | 'privacy' | 'confirmation'
const messages = ['intro', 'privacy', 'confirmation'] as const
const languages = ['en', 'fr'] as const
const t = (en: string, fr: string) => props.locale === 'en' ? en : fr
function value(event: Event) {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
function update(change: (settings: Settings) => void) {
  const definition = structuredClone(toRaw(props.definition))
  definition.designer ??= {}
  change(definition.designer)
  emit('update:definition', definition)
}
function setMessage(key: Message, lang: 'en' | 'fr', next: string) {
  update(settings => {
    const message = { en: settings[key]?.en ?? '', fr: settings[key]?.fr ?? '', [lang]: next }
    if (message.en || message.fr) settings[key] = message
    else delete settings[key]
  })
}
function messageLabel(key: Message) {
  if (key === 'intro') return t('Introduction', 'Introduction')
  if (key === 'privacy') return t('Privacy notice', 'Avis de confidentialité')
  return t('Confirmation in preview only', 'Confirmation dans l’aperçu seulement')
}
</script>

<template>
  <p>{{ t('For each message, enter both languages or leave both blank.', 'Pour chaque message, remplissez les deux langues ou laissez les deux champs vides.') }}</p>
  <div v-for="message in messages" :key="message" class="message">
    <gcds-textarea v-for="language in languages" :key="language" :id="'designer-' + message + '-' + language"
      :textarea-id="'designer-' + message + '-' + language" :name="'designer-' + message + '-' + language"
      :label="messageLabel(message) + ' (' + language.toUpperCase() + ')'" :lang="locale"
      :value="definition.designer?.[message]?.[language] ?? ''" rows="2" maxlength="2000" validate-on="other"
      @gcdsInput="setMessage(message, language, value($event))" />
  </div>
</template>

<style scoped>
.message { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: 1rem; }
</style>

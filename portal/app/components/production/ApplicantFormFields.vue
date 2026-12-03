<script setup lang="ts">
import { SurveyRenderer } from '@gcs-ssc-portal-portail/forms/components'
import { resolveSurvey, validateAnswers } from '@gcs-ssc-portal-portail/forms'
import type { SurveyAnswers, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import type { EditorErrorContext } from '@gcs-ssc-portal-portail/forms/useLocalErrorIndex'

const props = defineProps<{
  forms: readonly { formId: string; definition: SurveyDefinition }[]
  readonly?: boolean
  showErrors?: boolean
  identity?: Omit<EditorErrorContext['identity'], 'formId'>
  heading?: HTMLElement | null
}>()
const answers = defineModel<Record<string, SurveyAnswers>>({ required: true })
const { locale, t } = usePortalLocale()
const selectedId = ref(props.forms[0]?.formId)
const selected = computed(() => props.forms.find(form => form.formId === selectedId.value) ?? props.forms[0])
const empty: SurveyAnswers = {}
const ending = computed(() => selected.value
  ? resolveSurvey(selected.value.definition, answers.value[selected.value.formId] ?? empty).ending
  : undefined)
const errors = computed(() => props.forms.filter(({ formId, definition }) => {
  const response = answers.value[formId] ?? empty
  return resolveSurvey(definition, response).ending || Object.keys(validateAnswers(definition, response)).length
}))

function change(formId: string, value: SurveyAnswers) {
  answers.value = { ...answers.value, [formId]: value }
}

function select(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') selectedId.value = event.detail
}
function errorContext(): EditorErrorContext | null {
  const form = selected.value
  if (!form || !props.identity) return null
  return {
    identity: { ...props.identity, formId: form.formId },
    definition: form.definition, answers: answers.value[form.formId] ?? empty, heading: props.heading ?? null,
  }
}
</script>

<template>
  <gcds-notice v-if="showErrors && errors.length" :lang="locale" notice-role="danger" notice-title-tag="h3"
    :notice-title="t('Review the highlighted forms', 'Vérifiez les formulaires indiqués')">
    <ul>
      <li v-for="form in errors" :key="form.formId">
        <button class="applicant-form-error" type="button" @click="selectedId = form.formId">{{ form.definition.title[locale] }}</button>
      </li>
    </ul>
  </gcds-notice>
  <template v-if="readonly">
    <section v-for="form in forms" :key="form.formId" class="funding-application">
      <gcds-heading tag="h3">{{ form.definition.title[locale] }}</gcds-heading>
      <SurveyRenderer :definition="form.definition" :locale="locale" :model-value="answers[form.formId] ?? empty" readonly />
    </section>
  </template>
  <template v-else-if="selected">
    <gcds-select v-if="forms.length > 1" select-id="submission-form" name="submission-form" :lang="locale"
      :label="t('Form', 'Formulaire')" :value="selected.formId" @gcdsChange="select">
      <option v-for="form in forms" :key="form.formId" :value="form.formId">{{ form.definition.title[locale] }}</option>
    </gcds-select>
    <gcds-heading tag="h3">{{ selected.definition.title[locale] }}</gcds-heading>
    <gcds-text v-if="selected.definition.designer?.intro">{{ selected.definition.designer.intro[locale] }}</gcds-text>
    <gcds-text v-if="selected.definition.designer?.privacy">{{ selected.definition.designer.privacy[locale] }}</gcds-text>
    <gcds-notice v-if="ending" notice-role="info" notice-title-tag="h4" :lang="locale"
      :notice-title="t('This form ends here', 'Ce formulaire se termine ici')">
      <p>{{ ending[locale] }}</p>
    </gcds-notice>
    <SurveyRenderer :key="selected.formId" :definition="selected.definition" :locale="locale"
      :model-value="answers[selected.formId] ?? empty" :show-errors="showErrors" :error-context="errorContext"
      @update:model-value="change(selected.formId, $event)" />
  </template>
</template>

<style scoped>
.applicant-form-error { color: var(--gcds-link-default); text-decoration: underline; cursor: pointer; min-height: 44px; }
</style>

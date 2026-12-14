<script setup lang="ts">
import SurveyRenderer from '../../../../shared/forms/components/SurveyRenderer.vue'
import { resolveSurvey, validateAnswers } from '@gcs-ssc-portal-portail/forms'
import type { SurveyAnswers, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import type { EditorErrorContext } from '../../../../shared/forms/useLocalErrorIndex'

const props = defineProps<{
  forms: readonly { formId: string; definition: SurveyDefinition }[]
  readonly?: boolean
  financialSteps?: boolean
  claimEditor?: boolean
  forecastEditor?: boolean
  showErrors?: boolean
  identity?: Omit<EditorErrorContext['identity'], 'formId'>
  heading?: HTMLElement | null
}>()
const answers = defineModel<Record<string, SurveyAnswers>>({ required: true })
const { locale, t } = usePortalLocale()
const selectedId = ref(props.forms[0]?.formId)
const selected = computed(() => props.forms.find(form => form.formId === selectedId.value) ?? props.forms[0])
const step = computed(() => props.forms.findIndex(form => form.formId === selected.value?.formId))
const stepHeading = useTemplateRef<HTMLElement>('stepHeading')
async function moveStep(index: number) {
  const form = props.forms[index]
  if (!form) return
  const backwards = index < step.value
  selectedId.value = form.formId
  showingProgress.value = !backwards && index > 0
  await nextTick()
  if (!props.financialSteps) await nextTick()
  const destination = stepHeading.value ?? renderer.value?.summaryHeading
  destination?.focus()
}
const financialIndex = computed(() => props.forms.findIndex(form => form.definition.questions
  .some(question => question.type === (props.claimEditor ? 'claim' : 'forecast'))))
const claimDefinition = computed(() => props.claimEditor ? props.forms[financialIndex.value]?.definition : undefined)
const forecastEntry = computed(() => props.forecastEditor && step.value === financialIndex.value)
const claimEntry = computed(() => Boolean(claimDefinition.value && step.value === financialIndex.value))
const progressPage = computed(() => claimDefinition.value?.pages.find(page => page.id === 'progress'))
const expensesPage = computed(() => {
  const question = claimDefinition.value?.questions.find(item => item.type === 'claim')
  return question && claimDefinition.value?.pages.find(page => page.questionIds.includes(question.id))
})
const showingProgress = ref(false)
const claimPage = computed(() => claimEntry.value ? (showingProgress.value ? progressPage.value : expensesPage.value)?.id : undefined)
const renderer = useTemplateRef('renderer')
const formErrors = useTemplateRef<HTMLUListElement>('formErrors')
const errorTitle = computed(() => t('Review the highlighted forms', 'Vérifiez les formulaires indiqués'))
defineExpose({
  focusHeading: () => stepHeading.value?.focus(),
  correctionSummary: () => renderer.value?.summaryHeading ?? formErrors.value,
})
async function showProgress(value: boolean) {
  showingProgress.value = value
  await nextTick()
  stepHeading.value?.focus()
}
const previousProgress = computed(() => claimEntry.value && progressPage.value && !showingProgress.value
  ? () => showProgress(true) : undefined)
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
    definition: form.definition, answers: answers.value[form.formId] ?? empty, heading: props.heading ?? stepHeading.value,
  }
}
</script>

<template>
  <gcds-notice v-if="showErrors && errors.length" :lang="locale" notice-role="danger" notice-title-tag="h3"
    :notice-title="errorTitle">
    <ul ref="formErrors" tabindex="-1" :aria-label="errorTitle">
      <li v-for="form in errors" :key="form.formId">
        <button class="applicant-form-error" type="button" @click="moveStep(forms.indexOf(form))">{{ form.definition.title[locale] }}</button>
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
    <gcds-select v-if="!financialSteps && forms.length > 1" select-id="submission-form" name="submission-form" :lang="locale"
      :label="t('Form', 'Formulaire')" :value="selected.formId" @gcdsChange="select">
      <option v-for="form in forms" :key="form.formId" :value="form.formId">{{ form.definition.title[locale] }}</option>
    </gcds-select>
    <template v-if="claimEntry">
      <p class="claim-form-name">{{ t('Progress and expenditures', 'Progrès et dépenses') }}</p>
      <p v-if="progressPage || forms.length > 1" class="claim-step">{{ t('Step', 'Étape') }} {{ step + (showingProgress || !progressPage ? 1 : 2) }} {{ t('of', 'sur') }} {{ forms.length + (progressPage ? 1 : 0) }}</p>
      <h2 ref="stepHeading" tabindex="-1">{{ showingProgress ? t('Progress', 'Progrès') : t('Claim', 'Demande de remboursement') }}</h2>
    </template>
    <p v-else-if="financialSteps && forms.length > 1" :class="{ 'claim-step': forecastEditor }">{{ t('Step', 'Étape') }} {{ step + (progressPage && step > financialIndex ? 2 : 1) }} {{ t('of', 'sur') }} {{ forms.length + (progressPage ? 1 : 0) }}</p>
    <h2 v-if="forecastEntry" ref="stepHeading" tabindex="-1">{{ t('Forecast', 'Prévisions') }}</h2>
    <template v-else-if="forecastEditor">
      <h2 ref="stepHeading" tabindex="-1">{{ selected.formId.startsWith('gcs-section-') ? selected.definition.title[locale] : t('Project details', 'Détails du projet') }}</h2>
      <h3 v-if="!selected.formId.startsWith('gcs-section-')">{{ selected.definition.title[locale] }}</h3>
    </template>
    <h3 v-else-if="financialSteps && !claimEntry" ref="stepHeading" tabindex="-1">{{ selected.definition.title[locale] }}</h3>
    <gcds-heading v-else-if="!claimEntry" tag="h3">{{ selected.definition.title[locale] }}</gcds-heading>
    <gcds-text v-if="selected.definition.designer?.intro">{{ selected.definition.designer.intro[locale] }}</gcds-text>
    <gcds-text v-if="selected.definition.designer?.privacy">{{ selected.definition.designer.privacy[locale] }}</gcds-text>
    <gcds-notice v-if="ending" notice-role="info" notice-title-tag="h4" :lang="locale"
      :notice-title="t('This form ends here', 'Ce formulaire se termine ici')">
      <p>{{ ending[locale] }}</p>
    </gcds-notice>
    <SurveyRenderer ref="renderer" :key="selected.formId" :definition="selected.definition" :locale="locale"
      :forecast-editor="forecastEntry" :claim-editor="Boolean(claimEntry && !showingProgress)" :page-id="claimPage"
      :model-value="answers[selected.formId] ?? empty" :show-errors="showErrors" :error-context="errorContext"
      @update:model-value="change(selected.formId, $event)" />
    <gcds-button v-if="claimEntry && showingProgress" type="button" size="small" :lang="locale" @gcdsClick="showProgress(false)">
      {{ t('Next: claim', 'Suivant : demande') }}
    </gcds-button>
    <div v-if="financialSteps && !forecastEditor && forms.length > 1" class="funding-actions">
      <gcds-button v-if="step > 0 && !previousProgress" type="button" button-role="secondary" :lang="locale" @gcdsClick="moveStep(step - 1)">
        {{ t('Back', 'Retour') }}
      </gcds-button>
      <gcds-button v-if="step + 1 < forms.length && !(claimEntry && showingProgress)" type="button" :lang="locale" @gcdsClick="moveStep(step + 1)">
        {{ t('Next', 'Suivant') }}
      </gcds-button>
    </div>
  </template>
  <slot name="actions" :previous-progress="previousProgress"
    :previous-forecast-step="forecastEditor && step > 0 ? () => moveStep(step - 1) : undefined"
    :previous-forecast-title="forecastEditor && step > 0 && step - 1 !== financialIndex ? forms[step - 1]?.definition.title[locale] : undefined"
    :next-forecast-step="forecastEditor && step + 1 < forms.length ? () => moveStep(step + 1) : undefined"
    :active-form="selected" />
</template>

<style scoped>
.applicant-form-error { color: var(--gcds-link-default); text-decoration: underline; cursor: pointer; min-height: 44px; }
</style>

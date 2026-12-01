<script setup lang="ts">
import { fundingAmountQuestionId, fundingApplicationDefinition, fundingForm, fundingOpportunities } from '~/fixtures/funding'
import { applicationPreview, fundingPreviewAnswers } from '~/preview/funding'
import { validateAnswers } from '~/survey'
import type { AttachmentMetadata, SurveyAnswers } from '~/survey'
import type { EditorErrorContext } from '~/composables/useLocalErrorIndex'

definePageMeta({ designPreview: { options: applicationPreview } })

const { selected: preview } = usePortalPreview()
const state = computed(() => preview.value?.id === 'application' ? undefined : preview.value?.id)
const denied = computed(() => state.value === 'access-required')
const route = useRoute()
const { person } = usePortalDemo()
const { applications, loaded, save, storageProblem } = useFundingApplications()
const { locale, t, date, portalPath, browseQuery } = useFundingDisplay()
const opportunity = computed(() => fundingOpportunities.find(item => item.id === route.params.id))
const record = computed(() => state.value ? undefined : applications.value.find(item => item.opportunityId === opportunity.value?.id))
const definition = computed(() => record.value ? fundingApplicationDefinition(record.value.definition) : fundingForm(opportunity.value?.id ?? ''))
const answers = ref<SurveyAnswers>({})
const attachments = ref<AttachmentMetadata[]>([])
const mode = ref<'edit' | 'review' | 'receipt'>('edit')
const previewSubmission = ref<string | null>(null)
const submittedAt = computed(() => previewSubmission.value ?? record.value?.submittedAt)
const editable = computed(() => Boolean(opportunity.value && !opportunity.value.closed && state.value !== 'closed-draft' && !submittedAt.value))
const visible = computed(() => Boolean(opportunity.value && loaded.value && !denied.value && state.value !== 'unavailable' && (editable.value || record.value || submittedAt.value || state.value === 'closed-draft')))
const attempted = ref(false)
const status = ref<'saved' | 'save-error' | 'submit-error' | null>(null)
const heading = useTemplateRef('heading')

watch([() => route.params.id, () => person.value.id, loaded, state], () => {
  const example = state.value && !['start', 'validation', 'access-required', 'unavailable'].includes(state.value)
  answers.value = example ? { ...fundingPreviewAnswers } : { ...record.value?.answers }
  attachments.value = record.value?.attachments.slice() ?? []
  previewSubmission.value = state.value === 'receipt' || state.value === 'readonly' ? '2026-11-24T16:00:00.000Z' : null
  mode.value = state.value === 'receipt' ? 'receipt' : state.value === 'review' || state.value === 'submit-error' ? 'review' : 'edit'
  attempted.value = state.value === 'validation'
  status.value = state.value === 'save-error' || state.value === 'submit-error' ? state.value : null
}, { immediate: true })

const title = computed(() => t('Funding application', 'Demande de financement'))
useHead(() => ({ title: title.value }))
const editorTitle = computed(() => submittedAt.value
  ? mode.value === 'receipt' ? t('Application submitted', 'Demande soumise') : t('Submitted application', 'Demande soumise')
  : mode.value === 'review' ? t('Review your application', 'Vérifier votre demande') : definition.value.title[locale.value])

const responses = computed(() => editable.value || state.value ? { answers: answers.value, attachments: attachments.value } : {
  answers: record.value?.answers ?? {}, attachments: record.value?.attachments ?? []
})

function readErrorContext(): EditorErrorContext | null {
  if (!opportunity.value || !editable.value || mode.value !== 'edit') return null
  return {
    identity: { organizationId: '', personId: person.value.id, bundleId: opportunity.value.id, formId: 'project', revision: '', access: 'edit', editable: true },
    definition: definition.value, answers: answers.value, heading: heading.value
  }
}
async function focusHeading() {
  await nextTick()
  heading.value?.focus()
}
function saveDraft() {
  if (!editable.value || !opportunity.value) return
  status.value = state.value || save(opportunity.value.id, responses.value) ? 'saved' : 'save-error'
}
async function review() {
  if (!editable.value) return
  status.value = null
  attempted.value = true
  if (!Object.keys(validateAnswers(definition.value, answers.value)).length) mode.value = 'review'
  await focusHeading()
}
async function edit() {
  mode.value = 'edit'
  await focusHeading()
}
async function submit() {
  if (mode.value !== 'review' || !opportunity.value || !editable.value) return
  if (Object.keys(validateAnswers(definition.value, answers.value)).length || (!state.value && !save(opportunity.value.id, responses.value, true))) {
    status.value = 'submit-error'
    await focusHeading()
    return
  }
  if (state.value) previewSubmission.value = '2026-11-24T16:00:00.000Z'
  status.value = null
  mode.value = 'receipt'
  await focusHeading()
}
</script>

<template>
  <NuxtLink class="funding-back" :to="opportunity ? portalPath(`/funding/${opportunity.id}`, browseQuery) : portalPath('/funding', browseQuery)">{{ opportunity ? t('Back to opportunity', 'Retour à l’occasion') : t('Back to funding opportunities', 'Retour aux occasions de financement') }}</NuxtLink>
  <PortalPageHeading :title="title" :description="opportunity?.title[locale]" />
  <FundingStorageNotice :problem="storageProblem" />
  <gcds-notice v-if="denied" notice-role="info" notice-title-tag="h2" :lang="locale" :notice-title="t('You do not have access to this application', 'Vous n’avez pas accès à cette demande')">
    <p>{{ t('Ask your organization administrator for application access.', 'Demandez à l’administrateur de votre organisation de vous donner accès à cette demande.') }}</p>
  </gcds-notice>
  <p v-else-if="loaded && !visible">{{ t('This application is unavailable.', 'Cette demande est indisponible.') }}</p>
  <section v-if="visible" class="funding-application">
    <p>{{ t('Demo application. Use fictional information. Saving and submitting are simulated.', 'Demande de démonstration. Utilisez des renseignements fictifs. L’enregistrement et la soumission sont simulés.') }}</p>
    <h2 ref="heading" tabindex="-1">{{ editorTitle }}</h2>
    <p v-if="submittedAt">{{ t('Simulated receipt', 'Accusé de réception simulé') }} · {{ date(submittedAt) }}</p>
    <p v-else-if="!editable">{{ t('This opportunity is closed. The draft is read-only.', 'Cette occasion est fermée. Le brouillon est en lecture seule.') }}</p>
    <p v-if="status === 'saved'" role="status">{{ t('Demo draft saved.', 'Brouillon de démonstration enregistré.') }}</p>
    <gcds-notice v-else-if="status" notice-role="danger" notice-title-tag="h3" :lang="locale"
      :notice-title="status === 'save-error' ? t('The draft could not be saved', 'Le brouillon n’a pas pu être enregistré') : t('The application could not be submitted', 'La demande n’a pas pu être soumise')">
      <p>{{ t('Your answers are still here. Try again.', 'Vos réponses sont toujours ici. Réessayez.') }}</p>
    </gcds-notice>
    <form v-if="editable && mode === 'edit'" novalidate @submit.prevent.stop="review">
      <SurveyRenderer :currency-question-id="fundingAmountQuestionId" :key="opportunity?.id" v-model="answers" :definition="definition" :locale="locale" :show-errors="attempted" :error-context="readErrorContext" />
      <template v-if="definition.attachments?.enabled">
        <h3>{{ t('Supporting documents', 'Documents à l’appui') }}</h3>
        <SurveyAttachments v-model="attachments" :locale="locale" />
      </template>
      <div class="funding-actions">
        <gcds-button type="button" button-role="secondary" @click="saveDraft">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
        <gcds-button type="submit">{{ t('Review application', 'Vérifier la demande') }}</gcds-button>
      </div>
    </form>
    <template v-else>
      <SurveyRenderer :currency-question-id="fundingAmountQuestionId" :definition="definition" :model-value="responses.answers" :locale="locale" readonly />
      <template v-if="definition.attachments?.enabled">
        <h3>{{ t('Supporting documents', 'Documents à l’appui') }}</h3>
        <SurveyAttachments :model-value="responses.attachments" :locale="locale" readonly />
      </template>
      <div class="funding-actions">
        <template v-if="editable">
          <gcds-button type="button" button-role="secondary" @click="edit">{{ t('Edit answers', 'Modifier les réponses') }}</gcds-button>
          <gcds-button type="button" @click="submit">{{ t('Submit application (simulated)', 'Soumettre la demande (simulation)') }}</gcds-button>
        </template>
        <NuxtLink v-else :to="portalPath('/funding/applications')">{{ t('Go to your applications', 'Accéder à vos demandes') }}</NuxtLink>
      </div>
    </template>
  </section>
</template>

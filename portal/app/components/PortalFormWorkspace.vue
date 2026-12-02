<script setup lang="ts">
import { SurveyRenderer } from '@gcs-ssc-portal-portail/forms/components'
import { fundingAmountQuestionId, fundingApplicationDefinition, fundingForm, fundingOpportunities } from '~/fixtures/funding'
import { fundingPreviewAnswers } from '~/preview/funding'
import { designedAgreementForm, designedFormOrganization } from '~/fixtures/designed-forms'
import { designedAvailability } from '~/domain/designed-funding'
import { resolveSurvey, validateAnswers } from '@gcs-ssc-portal-portail/forms'
import type { AttachmentMetadata, SurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import type { EditorErrorContext } from '@gcs-ssc-portal-portail/forms/useLocalErrorIndex'

const props = defineProps<{ applicationId?: string; agreement?: { id: string; title: { en: string; fr: string } } }>()

const { selected: preview } = usePortalPreview()
const state = computed(() => preview.value?.id === 'application' ? undefined : preview.value?.id)
const denied = computed(() => state.value === 'access-required')
const { person } = usePortalDemo()
const { applications, loaded, save, storageProblem } = useFundingApplications()
const { locale, t, date, portalPath, browseQuery } = useFundingDisplay()
const opportunity = computed(() => props.agreement ? undefined : fundingOpportunities.find(item => item.id === props.applicationId))
const agreementDefinition = computed(() => props.agreement ? designedAgreementForm(props.applicationId ?? '') : undefined)
const found = computed(() => Boolean(opportunity.value || agreementDefinition.value))
const record = computed(() => state.value || !found.value ? undefined : applications.value.find(item => item.opportunityId === props.applicationId))
const definition = computed(() => record.value ? fundingApplicationDefinition(record.value.definition) : agreementDefinition.value ?? fundingForm(opportunity.value?.id ?? ''))
const agreementPath = computed(() => portalPath(props.agreement ? `/agreements/${props.agreement.id}` : '/agreements'))
const answers = ref<SurveyAnswers>({})
const attachments = ref<AttachmentMetadata[]>([])
const mode = ref<'edit' | 'review' | 'receipt' | 'exit'>('edit')
const pageId = ref<string>()
const designer = computed(() => definition.value.designer)
const formRoute = computed(() => resolveSurvey(definition.value, answers.value))
const activePageIndex = computed(() => Math.max(0, formRoute.value.pages.findIndex(page => page.id === pageId.value)))
const activePage = computed(() => formRoute.value.pages[activePageIndex.value])
const hasNextPage = computed(() => activePageIndex.value < formRoute.value.pages.length - 1)
const availability = computed(() => designedAvailability(definition.value, person.value.id))
const organization = computed(() => designedFormOrganization(person.value.id))
const blockedMessage = computed(() => ({
  available: t('This application is unavailable.', 'Cette demande est indisponible.'),
  upcoming: t('This form is not yet open for submissions.', 'Ce formulaire n’accepte pas encore les soumissions.'),
  closed: t('This form is closed for submissions.', 'Ce formulaire n’accepte plus les soumissions.'),
  ineligible: t('Your demo organization does not meet the audience rules for this form.', 'Votre organisation de démonstration ne répond pas aux critères de ce formulaire.')
}[availability.value]))
const previewSubmission = ref<string | null>(null)
const submittedAt = computed(() => previewSubmission.value ?? record.value?.submittedAt)
const editable = computed(() => Boolean(found.value && !opportunity.value?.closed && availability.value === 'available' && state.value !== 'closed-draft' && !submittedAt.value))
const visible = computed(() => Boolean(found.value && loaded.value && !denied.value && state.value !== 'unavailable' && (editable.value || record.value || submittedAt.value || state.value === 'closed-draft')))
const attempted = ref(false)
const status = ref<'saved' | 'save-error' | 'submit-error' | null>(null)
const heading = useTemplateRef('heading')

watch([() => props.applicationId, () => person.value.id, loaded, state], () => {
  const example = state.value && !['start', 'validation', 'access-required', 'unavailable'].includes(state.value)
  answers.value = example ? { ...fundingPreviewAnswers } : { ...record.value?.answers }
  attachments.value = record.value?.attachments.slice() ?? []
  pageId.value = record.value?.pageId
  previewSubmission.value = state.value === 'receipt' || state.value === 'readonly' ? '2026-11-24T16:00:00.000Z' : null
  mode.value = state.value === 'receipt' ? 'receipt' : state.value === 'review' || state.value === 'submit-error' ? 'review' : 'edit'
  attempted.value = state.value === 'validation'
  status.value = state.value === 'save-error' || state.value === 'submit-error' ? state.value : null
}, { immediate: true })

const title = computed(() => props.agreement ? t('Agreement form', 'Formulaire d’entente') : t('Funding application', 'Demande de financement'))
useHead(() => ({ title: designer.value ? definition.value.title[locale.value] : title.value }))
const editorTitle = computed(() => {
  if (submittedAt.value) {
    if (props.agreement) return t('Form submitted', 'Formulaire soumis')
    return mode.value === 'receipt' ? t('Application submitted', 'Demande soumise') : t('Submitted application', 'Demande soumise')
  }
  if (mode.value === 'review') return props.agreement ? t('Review your form', 'Vérifier votre formulaire') : t('Review your application', 'Vérifier votre demande')
  if (mode.value === 'exit') return t('Application ended', 'Demande terminée')
  return designer.value && activePage.value ? activePage.value.title[locale.value] : definition.value.title[locale.value]
})
const advanceLabel = computed(() => {
  if (designer.value && hasNextPage.value) return t('Next page', 'Page suivante')
  if (designer.value && formRoute.value.ending) return t('Continue', 'Continuer')
  return props.agreement ? t('Review form', 'Vérifier le formulaire') : t('Review application', 'Vérifier la demande')
})

const responses = computed(() => editable.value || state.value ? { answers: answers.value, attachments: attachments.value } : {
  answers: record.value?.answers ?? {}, attachments: record.value?.attachments ?? []
})

function readErrorContext(): EditorErrorContext | null {
  if (!props.applicationId || !editable.value || mode.value !== 'edit') return null
  return {
    identity: { organizationId: designer.value ? organization.value.id : '', personId: person.value.id, bundleId: props.applicationId, formId: 'project', revision: '', access: 'edit', editable: true },
    definition: definition.value, answers: answers.value, heading: heading.value
  }
}
async function focusHeading() {
  await nextTick()
  heading.value?.focus()
}
function saveDraft() {
  if (!editable.value || !props.applicationId || designer.value?.saveAndResume === false) return
  status.value = state.value || save(props.applicationId, {
    ...responses.value,
    pageId: designer.value ? activePage.value?.id : undefined
  }) ? 'saved' : 'save-error'
}
async function review() {
  if (!editable.value) return
  status.value = null
  attempted.value = true
  const errors = validateAnswers(definition.value, answers.value)
  const currentIndex = activePageIndex.value
  if (designer.value && activePage.value) {
    if (!activePage.value.activeQuestionIds.some(id => Object.hasOwn(errors, id))) {
      const next = formRoute.value.pages[currentIndex + 1]
      if (next) {
        pageId.value = next.id
        attempted.value = false
      } else if (formRoute.value.ending) {
        mode.value = 'exit'
      } else {
        const firstErrorPage = formRoute.value.pages.find(page => page.activeQuestionIds.some(id => Object.hasOwn(errors, id)))
        if (firstErrorPage) pageId.value = firstErrorPage.id
        else if (!Object.keys(errors).length) mode.value = 'review'
      }
    }
  } else if (!Object.keys(errors).length) {
    mode.value = 'review'
  }
  await focusHeading()
}
async function edit(targetPageId?: string) {
  if (targetPageId) pageId.value = targetPageId
  attempted.value = false
  mode.value = 'edit'
  await focusHeading()
}
function previousPage() {
  const previous = formRoute.value.pages[activePageIndex.value - 1]
  if (previous) void edit(previous.id)
}
async function submit() {
  if (mode.value !== 'review' || !props.applicationId || !editable.value) return
  if (formRoute.value.ending || Object.keys(validateAnswers(definition.value, answers.value)).length || (!state.value && !save(props.applicationId, responses.value, true))) {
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
  <NuxtLink v-if="agreement" class="funding-back" :to="agreementPath">{{ t('Back to agreement', 'Retour à l’entente') }}</NuxtLink>
  <NuxtLink v-else class="funding-back" :to="opportunity ? portalPath(`/funding/${opportunity.id}`, browseQuery) : portalPath('/funding', browseQuery)">{{ opportunity ? t('Back to opportunity', 'Retour à l’occasion') : t('Back to funding opportunities', 'Retour aux occasions de financement') }}</NuxtLink>
  <DemoPageHeading :title="designer ? definition.title[locale] : title" :description="agreement?.title[locale] ?? (designer ? organization.name[locale] : opportunity?.title[locale])" />
  <FundingStorageNotice :problem="storageProblem" />
  <gcds-notice v-if="denied" notice-role="info" notice-title-tag="h2" :lang="locale" :notice-title="t('You do not have access to this application', 'Vous n’avez pas accès à cette demande')">
    <p>{{ t('Ask your organization administrator for application access.', 'Demandez à l’administrateur de votre organisation de vous donner accès à cette demande.') }}</p>
  </gcds-notice>
  <p v-else-if="loaded && !visible">{{ blockedMessage }}</p>
  <section v-if="visible" class="funding-application">
    <p>{{ t('Use fictional information. Saving and submitting are simulated.', 'Utilisez des renseignements fictifs. L’enregistrement et la soumission sont simulés.') }}</p>
    <h2 ref="heading" tabindex="-1">{{ editorTitle }}</h2>
    <p v-if="submittedAt">{{ t('Simulated receipt', 'Accusé de réception simulé') }} · {{ date(submittedAt) }}</p>
    <p v-if="submittedAt && designer?.confirmation">{{ designer.confirmation[locale] }}</p>
    <p v-else-if="!editable && !submittedAt">{{ designer ? blockedMessage : t('This opportunity is closed. The draft is read-only.', 'Cette occasion est fermée. Le brouillon est en lecture seule.') }}</p>
    <template v-if="designer && activePageIndex === 0 && editable && mode === 'edit'">
      <p v-if="designer.intro">{{ designer.intro[locale] }}</p>
      <section v-if="designer.privacy">
        <h3>{{ t('Privacy notice', 'Avis de confidentialité') }}</h3>
        <p>{{ designer.privacy[locale] }}</p>
      </section>
    </template>
    <p v-if="status === 'saved'" role="status">{{ t('Demo draft saved.', 'Brouillon de démonstration enregistré.') }}</p>
    <gcds-notice v-else-if="status" notice-role="danger" notice-title-tag="h3" :lang="locale"
      :notice-title="status === 'save-error' ? t('The draft could not be saved', 'Le brouillon n’a pas pu être enregistré') : t('The application could not be submitted', 'La demande n’a pas pu être soumise')">
      <p>{{ t('Your answers are still here. Try again.', 'Vos réponses sont toujours ici. Réessayez.') }}</p>
    </gcds-notice>
    <form v-if="editable && mode === 'edit'" novalidate @submit.prevent.stop="review">
      <p v-if="designer">{{ t('Page', 'Page') }} {{ activePageIndex + 1 }} {{ t('of', 'sur') }} {{ formRoute.pages.length }}</p>
      <SurveyRenderer :page-id="designer ? activePage?.id : undefined" :currency-question-id="fundingAmountQuestionId" :key="applicationId" v-model="answers" :definition="definition" :locale="locale" :show-errors="attempted" :error-context="readErrorContext" />
      <template v-if="definition.attachments?.enabled">
        <h3>{{ t('Supporting documents', 'Documents à l’appui') }}</h3>
        <SurveyAttachments v-model="attachments" :locale="locale" />
      </template>
      <div class="funding-actions">
        <gcds-button v-if="designer && activePageIndex > 0" type="button" button-role="secondary" @click="previousPage">{{ t('Previous page', 'Page précédente') }}</gcds-button>
        <gcds-button v-if="designer?.saveAndResume !== false" type="button" button-role="secondary" @click="saveDraft">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
        <gcds-button type="submit">{{ advanceLabel }}</gcds-button>
      </div>
    </form>
    <template v-else-if="mode === 'exit' && editable">
      <p>{{ formRoute.ending?.[locale] }}</p>
      <gcds-button type="button" button-role="secondary" @click="edit()">{{ t('Go back to your answers', 'Revenir à vos réponses') }}</gcds-button>
    </template>
    <template v-else>
      <div v-if="designer && editable" class="funding-actions">
        <gcds-button v-for="page in formRoute.pages" :key="page.id" type="button" button-role="secondary" @click="edit(page.id)">{{ t('Change', 'Modifier') }} · {{ page.title[locale] }}</gcds-button>
      </div>
      <SurveyRenderer :currency-question-id="fundingAmountQuestionId" :definition="definition" :model-value="responses.answers" :locale="locale" readonly />
      <template v-if="definition.attachments?.enabled">
        <h3>{{ t('Supporting documents', 'Documents à l’appui') }}</h3>
        <SurveyAttachments :model-value="responses.attachments" :locale="locale" readonly />
      </template>
      <div class="funding-actions">
        <template v-if="editable">
          <gcds-button type="button" button-role="secondary" @click="edit()">{{ t('Edit answers', 'Modifier les réponses') }}</gcds-button>
          <gcds-button type="button" @click="submit">{{ agreement ? t('Submit form (simulated)', 'Soumettre le formulaire (simulation)') : t('Submit application (simulated)', 'Soumettre la demande (simulation)') }}</gcds-button>
        </template>
        <NuxtLink v-else-if="agreement" :to="agreementPath">{{ t('Back to agreement', 'Retour à l’entente') }}</NuxtLink>
        <NuxtLink v-else :to="portalPath('/funding/applications')">{{ t('Go to your applications', 'Accéder à vos demandes') }}</NuxtLink>
      </div>
    </template>
  </section>
</template>

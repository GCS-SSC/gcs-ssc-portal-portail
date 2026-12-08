<script setup lang="ts">
import { canonicalPagePath } from '../../../../shared/page-locales'
import { applicantEndpoint, applicantStatus, applicantSubmissionEndpoint, answersByForm, draftSchema, receiptSchema, reviewSchema } from '~/domain/applicant-business'
import type { ApplicantBundle, ApplicantPublication, ApplicantTarget } from '~/domain/applicant-business'
import { readClaimAnswer, resolveSurvey, validateAnswers } from '@gcs-ssc-portal-portail/forms'
import type { SurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import ApplicantFormFields from './ApplicantFormFields.vue'
import PortalFinancialRecordHeader from './PortalFinancialRecordHeader.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{
  target: ApplicantTarget
  publication: ApplicantPublication
  bundle: ApplicantBundle
  workspacePath: string
  draftId: string
}>()
const { t, locale, portalPath } = usePortalLocale()
const { user } = useApplicantSession()
const route = useRoute()
const router = useRouter()
const endpoint = (action = '') => applicantEndpoint(props.target, `drafts/${encodeURIComponent(props.draftId)}${action}`)
const { data: draft, status, load } = useApplicantResource(endpoint(), draftSchema)
const answers = ref<Record<string, SurveyAnswers>>({})
const review = shallowRef<ReturnType<typeof reviewSchema.parse>>()
const dirty = ref(false)
const pending = ref(false)
const showErrors = ref(false)
const saved = ref(false)
const failure = ref<'conflict' | 'denied' | 'validation' | 'request'>()
let disposed = false
const formFields = useTemplateRef('formFields')
const stageHeading = useTemplateRef<HTMLHeadingElement>('stageHeading')
const query = computed(() => ({ organization: props.target.organizationId, agency: props.publication.agencyId }))
const bundle = computed(() => draft.value?.bundle ?? props.bundle)
const matchesBundle = computed(() => draft.value?.forms.length === bundle.value.forms.length &&
  draft.value.forms.every((form, index) => form.formId === bundle.value.forms[index]?.formId))
const financialSubject = computed(() => props.target.subject === 'claim' || props.target.subject === 'forecast'
  ? props.target.subject : undefined)
const claimEditor = computed(() => financialSubject.value === 'claim' && !review.value)
const forecastEditor = computed(() => financialSubject.value === 'forecast' && !review.value)
const financialEditor = computed(() => claimEditor.value || forecastEditor.value)
const emptyClaim = computed(() => {
  if (!claimEditor.value) return false
  const form = bundle.value.forms.find(item => item.definition.questions.some(question => question.type === 'claim'))
  const question = form?.definition.questions.find(item => item.type === 'claim')
  return Boolean(form && question && !readClaimAnswer(answers.value[form.formId]?.[question.id] ?? '')?.rows.length)
})
const editorIdentity = computed(() => user.value && draft.value ? {
  organizationId: props.target.organizationId, personId: user.value.id,
  bundleId: props.draftId, revision: String(draft.value.revision),
  access: 'edit' as const, editable: !review.value && !pending.value,
} : undefined)

watch(draft, value => {
  if (value) answers.value = answersByForm(value.forms)
})

function updateAnswers(value: Record<string, SurveyAnswers>) {
  answers.value = value
  dirty.value = true
  saved.value = false
}

function beforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}
const unregister = router.beforeEach(to => {
  if (!dirty.value) return
  if (canonicalPagePath(to.path) === canonicalPagePath(route.path) && JSON.stringify(to.query) === JSON.stringify(route.query)) return
  return window.confirm(t('Leave without saving your edits?', 'Quitter sans enregistrer vos modifications?'))
})
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onScopeDispose(() => {
  disposed = true
  unregister()
  window.removeEventListener('beforeunload', beforeUnload)
})

async function focusStage() {
  await nextTick()
  if (stageHeading.value) stageHeading.value.focus()
  else formFields.value?.focusHeading()
}

async function write(action: 'save' | 'review' | 'submit' | 'cancel') {
  if (!draft.value || pending.value) return
  if (action === 'cancel' && !window.confirm(t('Cancel this draft?', 'Annuler ce brouillon?'))) return
  pending.value = true
  saved.value = false
  failure.value = undefined
  try {
    if (action === 'cancel') {
      draft.value = draftSchema.parse(await $fetch(endpoint('/cancel'), {
        method: 'POST', body: { expectedRevision: draft.value.revision },
      }))
      dirty.value = false
      return
    }
    if (action === 'save' || (action === 'review' && dirty.value)) {
      const updated = draftSchema.parse(await $fetch<unknown>(endpoint(), { method: 'PUT', body: {
        expectedRevision: draft.value.revision, publicationId: draft.value.publicationId,
        forms: bundle.value.forms.map(({ formId }) => ({ formId, answers: answers.value[formId] ?? {} })),
      } }))
      draft.value = updated
      answers.value = answersByForm(updated.forms)
      dirty.value = false
      saved.value = true
    }
    if (action === 'review') {
      showErrors.value = true
      if (bundle.value.forms.some(({ formId, definition }) => resolveSurvey(definition, answers.value[formId] ?? {}).ending)) {
        failure.value = 'validation'
        return
      }
      review.value = reviewSchema.parse(await $fetch<unknown>(endpoint('/review'), {
        method: 'POST', body: { expectedRevision: draft.value.revision },
      }))
      await focusStage()
    }
    if (action === 'submit' && review.value) {
      const receipt = receiptSchema.parse(await $fetch<unknown>(applicantSubmissionEndpoint(props.target, props.draftId), {
        method: 'POST', body: { expectedRevision: draft.value.revision, reviewToken: review.value.reviewToken },
      }))
      if (!disposed) {
        await navigateTo(portalPath(props.workspacePath, { ...query.value, submission: receipt.submissionId }), { replace: true })
      }
    }
  } catch (error) {
    switch (applicantStatus(error)) {
      case 409:
        failure.value = 'conflict'
        review.value = undefined
        await focusStage()
        break
      case 403: failure.value = 'denied'; break
      case 422:
        failure.value = 'validation'
        review.value = undefined
        break
      default: failure.value = 'request'
    }
  } finally {
    pending.value = false
  }
}

async function saveAndContinue(form: Pick<ApplicantBundle['forms'][number], 'formId' | 'definition'> | undefined, advance: () => Promise<void>) {
  if (!form) return
  await write('save')
  if (!saved.value) return
  if (Object.keys(validateAnswers(form.definition, answers.value[form.formId] ?? {})).length) {
    showErrors.value = true
    return
  }
  showErrors.value = false
  await advance()
}

async function edit() {
  review.value = undefined
  failure.value = undefined
  await focusStage()
}

async function reloadDraft() {
  if (dirty.value && !window.confirm(t('Discard unsaved edits and reload the draft?', 'Abandonner les modifications non enregistrées et recharger le brouillon?'))) return
  dirty.value = false
  saved.value = false
  failure.value = undefined
  await load()
  await focusStage()
}
</script>

<template>
  <article :class="{ 'portal-submission': financialSubject }">
    <PortalFinancialRecordHeader v-if="financialSubject" :subject="financialSubject"
      :agreement="{ id: target.contextId, title: publication.context.title, number: publication.context.agreementNumber }"
      :organization-id="target.organizationId" :agency-id="publication.agencyId"
      :role="publication.subjectRole" :state="draft?.submissionState" :revision="draft?.revision" />
    <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
    <template v-else-if="draft?.submissionId">
      <NuxtLink :to="portalPath(workspacePath, { ...query, submission: draft.submissionId })">{{ t('View submission receipt', 'Voir l’accusé de réception') }}</NuxtLink>
    </template>
    <template v-else-if="draft?.terminal">
      <p role="status">{{ t('Draft cancelled', 'Brouillon annulé') }}</p>
      <NuxtLink :to="portalPath(workspacePath, query)">{{ t('Back to submissions', 'Retour aux dossiers') }}</NuxtLink>
    </template>
    <template v-else-if="!matchesBundle">
      <p role="alert">{{ t('The published forms changed. Start a new draft to use the current forms.', 'Les formulaires publiés ont changé. Commencez un brouillon pour utiliser les formulaires actuels.') }}</p>
      <NuxtLink :to="portalPath(workspacePath, query)">{{ t('Back to submissions', 'Retour aux dossiers') }}</NuxtLink>
    </template>
    <template v-else>
      <h2 v-if="!financialEditor" ref="stageHeading" tabindex="-1">{{ review ? t('Review your answers', 'Vérifier vos réponses') : t('Draft', 'Brouillon') }}</h2>
      <p v-if="!review && !financialEditor">{{ t('Save your draft to keep a record of your edits. Use this page’s address to return to it.', 'Enregistrez le brouillon pour conserver vos modifications. Utilisez l’adresse de cette page pour y revenir.') }}</p>
      <gcds-error-message v-if="failure" message-id="draft-action-error" role="alert">
        <template v-if="failure === 'conflict'">{{ t('The draft, its publication, or a financial balance changed. Review again or open the latest saved draft.', 'Le brouillon, sa publication ou un solde a changé. Vérifiez de nouveau ou ouvrez le dernier brouillon enregistré.') }}</template>
        <template v-else-if="failure === 'denied'">{{ t('You do not have access to complete this action.', 'Vous n’avez pas l’accès nécessaire pour effectuer cette action.') }}</template>
        <template v-else-if="failure === 'validation'">{{ t('Review your answers and the current financial limits before submitting.', 'Vérifiez vos réponses et les limites financières actuelles avant de soumettre.') }}</template>
        <template v-else>{{ t('The action could not be completed. Try again.', 'Impossible d’effectuer cette action. Réessayez.') }}</template>
      </gcds-error-message>
      <gcds-notice v-if="review?.advisories.length" :lang="locale" notice-role="warning" notice-title-tag="h3"
        :notice-title="t('Check the current financial balances', 'Vérifiez les soldes financiers actuels')">
        <ul>
          <li v-for="advisory in review.advisories" :key="`${advisory.formId}:${advisory.answerId}`">
            {{ bundle.forms.find(form => form.formId === advisory.formId)?.definition.title[locale] }}
            {{ t('has an amount above the current balance.', 'contient un montant supérieur au solde actuel.') }}
          </li>
        </ul>
      </gcds-notice>
      <form :class="{ 'claim-editor': claimEditor, 'forecast-editor': forecastEditor }" novalidate @submit.prevent.stop="write('save')">
        <div :inert="pending">
          <ApplicantFormFields ref="formFields" :forms="bundle.forms" :model-value="answers" :readonly="Boolean(review)"
            :claim-editor="claimEditor" :forecast-editor="forecastEditor"
            :financial-steps="target.subject === 'claim' || target.subject === 'forecast'"
            :show-errors="showErrors && !review" :identity="editorIdentity" :heading="stageHeading"
            @update:model-value="updateAnswers">
            <template #actions="{ previousProgress, previousForecastStep, previousForecastTitle, nextForecastStep, activeForm }">
              <p v-if="saved && !review" role="status">{{ t('Draft saved.', 'Brouillon enregistré.') }}</p>
              <div :class="financialEditor ? 'claim-actions' : 'funding-actions'">
                <template v-if="review">
                  <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="edit">{{ t('Edit answers', 'Modifier les réponses') }}</gcds-button>
                  <gcds-button type="button" :lang="locale" :disabled="pending" @gcdsClick="write('submit')">{{ t('Submit', 'Soumettre') }}</gcds-button>
                </template>
                <template v-else>
                  <button v-if="previousProgress || previousForecastStep" type="button" class="claim-previous" @click="(previousProgress ?? previousForecastStep)?.()">
                    {{ previousProgress ? t('Previous: progress', 'Précédent : progrès')
                      : previousForecastTitle ? t(`Previous: ${previousForecastTitle}`, `Précédent : ${previousForecastTitle}`)
                        : t('Previous: forecast', 'Précédent : prévisions') }}
                  </button>
                  <gcds-button type="submit" button-role="secondary" :size="financialEditor ? 'small' : undefined" :lang="locale" :disabled="pending">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
                  <gcds-button v-if="nextForecastStep" type="button" button-role="secondary" size="small" :lang="locale" :disabled="pending"
                    @gcdsClick="saveAndContinue(activeForm, nextForecastStep)">
                    {{ t('Save and continue', 'Enregistrer et continuer') }}
                  </gcds-button>
                  <gcds-button v-else type="button" :size="financialEditor ? 'small' : undefined" :lang="locale" :disabled="pending || emptyClaim" @gcdsClick="write('review')">{{ claimEditor ? t('Review report', 'Vérifier le rapport') : forecastEditor ? t('Save and review', 'Enregistrer et vérifier') : t('Review', 'Vérifier') }}</gcds-button>
                </template>
                <div :class="financialEditor ? 'claim-actions claim-draft-exits' : 'draft-exits'">
                  <gcds-button type="button" button-role="secondary" :size="financialEditor ? 'small' : undefined" :lang="locale" :disabled="pending" @gcdsClick="write('cancel')">
                    {{ t('Cancel draft', 'Annuler le brouillon') }}
                  </gcds-button>
                  <gcds-button v-if="failure === 'conflict'" type="button" button-role="secondary" :size="financialEditor ? 'small' : undefined" :lang="locale" :disabled="pending" @gcdsClick="reloadDraft">
                    {{ t('Reload saved draft', 'Recharger le brouillon enregistré') }}
                  </gcds-button>
                  <NuxtLink :to="portalPath(workspacePath, query)">{{ t('Back to submissions', 'Retour aux dossiers') }}</NuxtLink>
                </div>
              </div>
            </template>
          </ApplicantFormFields>
        </div>
      </form>
    </template>
  </article>
</template>

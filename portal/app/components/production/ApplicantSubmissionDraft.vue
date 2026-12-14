<script setup lang="ts">
import { applicationChecksComplete } from '../../../../shared/applicationChecks'
import type { ApplicationChecks } from '../../../../shared/applicationChecks'
import { applicationAmount } from '~/domain/application-editor'
import ApplicantChecks from './ApplicantChecks.vue'
import ApplicantEligibility from './ApplicantEligibility.vue'
import { canonicalPagePath } from '../../../../shared/page-locales'
import { applicantEndpoint, applicantStatus, applicantSubmissionEndpoint, answersByForm, draftSchema, receiptSchema, reviewSchema } from '~/domain/applicant-business'
import type { ApplicantBundle, ApplicantPublication, ApplicantTarget, DraftSummary } from '~/domain/applicant-business'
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
  summary?: DraftSummary
  closed?: boolean
}>()
const { t, locale, portalPath } = usePortalLocale()
const { user } = useApplicantSession()
const route = useRoute()
const router = useRouter()
const endpoint = (action = '') => applicantEndpoint(props.target, `drafts/${encodeURIComponent(props.draftId)}${action}`)
const { data: draft, status, responseStatus, load } = useApplicantResource(endpoint(), draftSchema)
const answers = ref<Record<string, SurveyAnswers>>({})
const review = shallowRef<ReturnType<typeof reviewSchema.parse>>()
const dirty = ref(false)
const pending = ref(false)
const showErrors = ref(false)
const saved = ref(false)
const failure = ref<'conflict' | 'denied' | 'validation' | 'request'>()
let disposed = false
const actionError = useTemplateRef<HTMLElement>('actionError')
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

const application = computed(() => props.target.subject === 'application')
const canSubmit = computed(() => !application.value || props.publication.subjectRole === 'manager')
const locked = computed(() => application.value && (props.closed || props.publication.intakePaused))
const checks = ref<ApplicationChecks>()
const editingEligibility = ref(false)
const amount = ref('')
const invalidAmount = computed(() => applicationAmount(amount.value) === null)
const checkSection = useTemplateRef<HTMLElement>('checkSection')
const incomplete = computed(() => checks.value && !applicationChecksComplete(checks.value, props.publication.context.information ?? {}))
const incompatible = computed(() => application.value && (responseStatus.value === 409 || (draft.value && !matchesBundle.value)))

watch(draft, value => {
  if (!value) return
  if (application.value && dirty.value && !value.terminal) return
  answers.value = answersByForm(value.forms)
  checks.value = value.applicationChecks
  const cents = checks.value?.amountCents
  amount.value = cents === undefined ? '' : (cents / 100).toFixed(2)
  editingEligibility.value = application.value && !checks.value?.eligible
})

function changeChecks(value: ApplicationChecks) {
  checks.value = value
  dirty.value = true
  saved.value = false
  review.value = undefined
}

function changeAmount(value: string) {
  amount.value = value
  if (checks.value) changeChecks({ ...checks.value, amountCents: applicationAmount(value) ?? undefined })
}

async function answerEligibility(eligible: boolean) {
  if (pending.value) return
  checks.value = { ...checks.value, eligible }
  review.value = undefined
  if (eligible !== draft.value?.applicationChecks?.eligible) {
    await write('eligibility')
    if (!saved.value) return
  }
  editingEligibility.value = !eligible
  if (eligible) await focusStage()
}

async function restart() {
  const expectedRevision = draft.value?.revision ?? props.summary?.revision
  if (!expectedRevision || pending.value || !window.confirm(t('Cancel this draft and start over? You will lose its saved answers.', 'Annuler ce brouillon et recommencer? Vous perdrez les réponses enregistrées.'))) return
  pending.value = true
  try {
    await $fetch(endpoint('/cancel'), { method: 'POST', body: { expectedRevision } })
    dirty.value = false
    await navigateTo(portalPath(props.workspacePath, query.value), { replace: true })
  } catch {
    failure.value = 'request'
  } finally {
    pending.value = false
  }
}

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

async function focusCorrections() {
  await nextTick()
  if (disposed || pending.value || document.activeElement !== document.body) return
  const summary = formFields.value?.correctionSummary() ?? actionError.value
  summary?.focus()
}

async function write(action: 'save' | 'eligibility' | 'review' | 'submit' | 'cancel') {
  if (!draft.value || pending.value || locked.value) return
  if (application.value && action !== 'cancel' && action !== 'eligibility') {
    if (!checks.value || !checks.value.eligible) return
    if (invalidAmount.value || (action === 'review' && incomplete.value)) {
      showErrors.value = true
      await nextTick()
      checkSection.value?.focus()
      return
    }
  }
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
    if (action === 'eligibility' || action === 'save' || (action === 'review' && dirty.value)) {
      const applicationChecks = action === 'eligibility' && checks.value
        ? { ...draft.value.applicationChecks, eligible: checks.value.eligible }
        : checks.value
      const updated = draftSchema.parse(await $fetch<unknown>(endpoint(), { method: 'PUT', body: {
        ...(application.value ? { applicationChecks } : {}),
        expectedRevision: draft.value.revision, publicationId: draft.value.publicationId,
        forms: action === 'eligibility' ? draft.value.forms : bundle.value.forms.map(({ formId }) => ({ formId, answers: answers.value[formId] ?? {} })),
      } }))
      draft.value = updated
      if (action !== 'eligibility') dirty.value = false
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
    if (action === 'review' && failure.value === 'validation') await focusCorrections()
  }
}

async function saveAndContinue(form: Pick<ApplicantBundle['forms'][number], 'formId' | 'definition'> | undefined, advance: () => Promise<void>) {
  if (!form) return
  await write('save')
  if (!saved.value) return
  if (Object.keys(validateAnswers(form.definition, answers.value[form.formId] ?? {})).length) {
    showErrors.value = true
    await focusCorrections()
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
  if (application.value) {
    window.location.reload()
    return
  }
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
    <p v-if="locked" role="status">{{ publication.intakePaused ? t('Applications are paused. Your draft is saved.', 'La réception des demandes est suspendue. Votre brouillon est enregistré.') : t('The application window is closed.', 'La période de demande est fermée.') }}</p>
    <template v-if="incompatible">
      <p role="alert">{{ t('The published application changed. Your saved answers cannot be used for this version. They remain saved until you cancel.', 'La demande publiée a changé. Vos réponses ne peuvent pas servir pour cette version. Elles restent enregistrées jusqu’à l’annulation.') }}</p>
      <div class="funding-actions">
        <NuxtLink :to="portalPath('/funding/applications', { organization: target.organizationId })">{{ t('Return to saved work', 'Retour aux demandes enregistrées') }}</NuxtLink>
        <gcds-button v-if="summary && !locked" type="button" :lang="locale" :disabled="pending" @gcdsClick="restart">{{ t('Cancel draft and restart', 'Annuler le brouillon et recommencer') }}</gcds-button>
        <gcds-button type="button" :lang="locale" button-role="secondary" @gcdsClick="reloadDraft">{{ t('Retry', 'Réessayer') }}</gcds-button>
      </div>
      <p v-if="failure" role="alert">{{ t('Unable to cancel. Reload the page and try again.', 'Annulation impossible. Rechargez la page et réessayez.') }}</p>
    </template>
    <ApplicantResourceNotice v-else-if="status !== 'ready'" :state="status" @retry="load" />
    <template v-else-if="draft?.submissionId">
      <NuxtLink :to="portalPath(workspacePath, { ...query, submission: draft.submissionId })">{{ t('View submission receipt', 'Voir l’accusé de réception') }}</NuxtLink>
    </template>
    <template v-else-if="draft?.terminal">
      <p role="status">{{ t('Draft cancelled', 'Brouillon annulé') }}</p>
      <NuxtLink :to="portalPath(workspacePath, query)">{{ t('Back to submissions', 'Retour aux dossiers') }}</NuxtLink>
    </template>
    <template v-else-if="locked">
      <h2>{{ t('Draft', 'Brouillon') }}</h2>
      <ApplicantChecks v-if="checks" :checks="checks" :statement="publication.context.information?.eligibility?.[locale]" readonly />
      <ApplicantFormFields :forms="bundle.forms" :model-value="answers" readonly />
      <NuxtLink :to="portalPath('/funding/applications', { organization: target.organizationId })">{{ t('Your applications', 'Vos demandes') }}</NuxtLink>
    </template>
    <template v-else-if="!matchesBundle">
      <p role="alert">{{ t('The published forms changed. Start a new draft to use the current forms.', 'Les formulaires publiés ont changé. Commencez un brouillon pour utiliser les formulaires actuels.') }}</p>
      <NuxtLink :to="portalPath(workspacePath, query)">{{ t('Back to submissions', 'Retour aux dossiers') }}</NuxtLink>
    </template>
    <template v-else>
      <h2 v-if="!financialEditor" ref="stageHeading" tabindex="-1">{{ review ? t('Review your answers', 'Vérifier vos réponses') : t('Draft', 'Brouillon') }}</h2>
      <p v-if="!review && !financialEditor">{{ t('Save your draft to keep a record of your edits. Use this page’s address to return to it.', 'Enregistrez le brouillon pour conserver vos modifications. Utilisez l’adresse de cette page pour y revenir.') }}</p>
      <gcds-error-message v-if="failure" ref="actionError" tabindex="-1" message-id="draft-action-error" role="alert">
        <template v-if="application && failure === 'conflict'">{{ t('The draft or opportunity changed. Check whether applications are still open and reload your saved draft.', 'Le brouillon ou la possibilité a changé. Vérifiez si la période de demande est toujours ouverte et rechargez le brouillon enregistré.') }}</template>
        <template v-else-if="failure === 'conflict'">{{ t('The draft, its publication, or a financial balance changed. Review again or open the latest saved draft.', 'Le brouillon, sa publication ou un solde a changé. Vérifiez de nouveau ou ouvrez le dernier brouillon enregistré.') }}</template>
        <template v-else-if="failure === 'denied'">{{ t('You do not have access to complete this action.', 'Vous n’avez pas l’accès nécessaire pour effectuer cette action.') }}</template>
        <template v-else-if="application && failure === 'validation'">{{ t('Correct the highlighted answers before review.', 'Corrigez les réponses indiquées avant la révision.') }}</template>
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
      <template v-if="application && editingEligibility">
        <ApplicantEligibility :publication="publication" :eligible="checks?.eligible" :pending="pending" @answer="answerEligibility" />
        <div class="funding-actions">
          <gcds-button v-if="failure" type="button" :lang="locale" :disabled="pending" @gcdsClick="answerEligibility(Boolean(checks?.eligible))">{{ t('Retry save', 'Réessayer l’enregistrement') }}</gcds-button>
          <gcds-button v-if="failure === 'conflict'" type="button" :lang="locale" @gcdsClick="reloadDraft">{{ t('Reload saved draft', 'Recharger le brouillon enregistré') }}</gcds-button>
          <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="write('cancel')">{{ t('Cancel draft', 'Annuler le brouillon') }}</gcds-button>
        </div>
      </template>
      <form v-else :class="{ 'claim-editor': claimEditor, 'forecast-editor': forecastEditor }" novalidate @submit.prevent.stop="write('save')">
        <div :inert="pending">
          <div v-if="application && checks" ref="checkSection" tabindex="-1">
            <p v-if="!review && incomplete && (showErrors || saved || (draft && draft.revision > 1))" role="alert">{{ t('Complete the required checks before review.', 'Terminez les vérifications obligatoires avant la révision.') }}</p>
            <ApplicantChecks :checks="checks" :statement="publication.context.information?.eligibility?.[locale]" :information="publication.context.information"
              :amount="amount" :invalid-amount="invalidAmount" :readonly="Boolean(review)" :show-errors="showErrors || saved || Boolean(draft && draft.revision > 1)"
              @change="changeChecks" @amount="changeAmount" @edit="editingEligibility = true; focusStage()" />
          </div>
          <ApplicantFormFields ref="formFields" :forms="bundle.forms" :model-value="answers" :readonly="Boolean(review)"
            :claim-editor="claimEditor" :forecast-editor="forecastEditor"
            :financial-steps="target.subject === 'claim' || target.subject === 'forecast'"
            :show-errors="showErrors && !review" :identity="editorIdentity" :heading="stageHeading"
            @update:model-value="updateAnswers">
            <template #actions="{ previousProgress, previousForecastStep, previousForecastTitle, nextForecastStep, activeForm }">
              <p v-if="saved && !review && !dirty" role="status">{{ t('Draft saved.', 'Brouillon enregistré.') }}</p>
              <div :class="financialEditor ? 'claim-actions' : 'funding-actions'">
                <template v-if="review">
                  <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="edit">{{ t('Edit answers', 'Modifier les réponses') }}</gcds-button>
                  <gcds-button v-if="canSubmit" type="button" :lang="locale" :disabled="pending" @gcdsClick="write('submit')">{{ t('Submit', 'Soumettre') }}</gcds-button>
                  <p v-if="!canSubmit">{{ t('An application manager must submit this draft.', 'Une personne responsable des demandes doit soumettre ce brouillon.') }}</p>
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

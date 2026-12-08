<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { allocatedDraftId, agreementCategoryPath, recordPath, applicantEndpoint, applicantStatus, draftSchema, draftSummariesSchema, publicationSchema, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantTarget } from '~/domain/applicant-business'
import SubmissionIndicators from '../../../../shared/components/SubmissionIndicators.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'
import ApplicantSubmissionDraft from './ApplicantSubmissionDraft.vue'
import ApplicantSubmissionList from './ApplicantSubmissionList.vue'

const props = defineProps<{
  target: ApplicantTarget
  workspacePath: string
  draftId?: string
  formId?: string
}>()
const { t, locale, portalPath } = usePortalLocale()
const subjectLabel = useApplicantSubjectLabels()
const { data: publication, status, load } = useApplicantResource(applicantEndpoint(props.target, 'publication'), publicationSchema)
const bundle = computed(() => publication.value?.bundles.find(item => item.subject === props.target.subject &&
  (!props.formId || item.forms.some(form => form.formId === props.formId))))
const { data: drafts, status: draftStatus } = useApplicantResource(
  () => bundle.value ? applicantEndpoint(props.target, 'drafts') : undefined,
  draftSummariesSchema,
)
const financial = computed(() => props.target.subject === 'claim' || props.target.subject === 'forecast')
const claim = computed(() => props.target.subject === 'claim')
const startLabel = computed(() => {
  if (props.target.subject === 'claim') return t('Start a claim', 'Commencer une demande de remboursement')
  if (props.target.subject === 'forecast') return t('Start a forecast', 'Commencer une prévision')
  return t('Start a draft', 'Commencer un brouillon')
})
const selectedForm = computed(() => props.formId ? bundle.value?.forms[0] : undefined)
const parentPath = computed(() => {
  if (!publication.value || !props.formId) return undefined
  const category = selectedForm.value?.otherForm?.category
  return category ? agreementCategoryPath(publication.value, category.id) : recordPath(publication.value)
})
const startId = ref('')
const starting = ref(false)
const startError = ref<unknown>()
const query = computed(() => ({
  organization: props.target.organizationId,
  ...(publication.value?.agencyId ? { agency: publication.value.agencyId } : {}),
}))
const isOpen = computed(() => {
  const context = publication.value?.context
  return context && Date.parse(context.opensAt) <= Date.now() && Date.now() < Date.parse(context.closesAt)
})

async function start() {
  if (!publication.value || !bundle.value || starting.value) return
  starting.value = true
  startError.value = undefined
  const target = { ...props.target, agencyId: publication.value.agencyId }
  try {
    startId.value ||= allocatedDraftId.parse(await $fetch<unknown>(applicantEndpoint(target, 'drafts'), { method: 'POST', body: {} })).id
    const endpoint = applicantEndpoint(target, `drafts/${startId.value}`)
    try {
      await $fetch<unknown>(endpoint, { method: 'PUT', body: {
        expectedRevision: 0, publicationId: publication.value.publicationId,
        forms: bundle.value.forms.map(({ formId }) => ({ formId, answers: {} })),
      } }).then(draftSchema.parse)
    } catch (error) {
      if (applicantStatus(error) !== 409) throw error
      await $fetch<unknown>(endpoint).then(draftSchema.parse)
    }
    await navigateTo(portalPath(props.workspacePath, { ...query.value, draft: startId.value }))
  } catch (error) {
    startError.value = error
  } finally {
    starting.value = false
  }
}
</script>

<template>
  <DemoPageHeading v-if="!financial || !draftId || !bundle || status !== 'ready'" :title="selectedForm?.definition.title[locale] ?? publication?.context.title[locale] ?? subjectLabel(target.subject)"
    :description="publication && !financial ? subjectLabel(target.subject) : undefined" />
  <gcds-text v-if="financial && publication && !draftId" class="financial-reference" size="small" text-role="secondary">
    {{ publication.context.agreementNumber ?? displayRecordId('agreement', target.contextId) }}
  </gcds-text>
  <NuxtLink v-if="parentPath" :to="portalPath(parentPath, query)">{{ t('Back to other forms', 'Retour aux autres formulaires') }}</NuxtLink>
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <ApplicantResourceNotice v-else-if="!publication || (draftId && !bundle)" state="unavailable" />
  <ApplicantSubmissionDraft v-else-if="draftId && bundle" :key="draftId" :publication="publication" :bundle="bundle"
    :target="{ ...target, agencyId: publication.agencyId }" :workspace-path="workspacePath" :draft-id="draftId" />
  <template v-else>
    <gcds-heading v-if="financial" tag="h2" margin-top="0">{{ subjectLabel(target.subject) }}</gcds-heading>
    <div v-if="bundle && (!financial || draftStatus === 'ready')" :class="financial ? 'financial-start' : 'funding-actions'">
      <template v-if="financial && isOpen && !publication.atCapacity">
        <gcds-heading tag="h3" margin-top="0" margin-bottom="100">{{ claim ? t('New claim', 'Nouvelle demande de remboursement') : t('New forecast', 'Nouvelle prévision') }}</gcds-heading>
        <gcds-text size="small" margin-bottom="100">{{ claim ? t('Report expenses for this agreement.', 'Déclarez les dépenses de cette entente.') : t('Estimate expenses for this agreement.', 'Estimez les dépenses de cette entente.') }}</gcds-text>
      </template>
      <gcds-button v-if="isOpen && !publication.atCapacity && draftStatus === 'ready'" :lang="locale" :size="financial ? 'small' : undefined" :disabled="starting" @gcdsClick="start">{{ startLabel }}</gcds-button>
      <p v-else-if="publication.atCapacity">{{ t('This form has reached its submission limit.', 'Ce formulaire a atteint sa limite de soumissions.') }}</p>
      <p v-else-if="!isOpen">{{ t('The submission window is closed.', 'La période de soumission est fermée.') }}</p>
    </div>
    <gcds-error-message v-if="startError" message-id="draft-start-error" role="alert">
      {{ applicantStatus(startError) === 403
        ? t('You do not have access to create a draft.', 'Vous n’avez pas l’accès nécessaire pour créer un brouillon.')
        : t('The draft could not be started. Refresh the page or try again.', 'Impossible de commencer le brouillon. Actualisez la page ou réessayez.') }}
    </gcds-error-message>
    <template v-if="!financial && drafts?.length">
      <gcds-heading tag="h2">{{ t('Saved drafts', 'Brouillons enregistrés') }}</gcds-heading>
      <ul class="applicant-drafts">
        <li v-for="draft in drafts" :key="draft.id">
          <NuxtLink :to="portalPath(workspacePath, { ...query, draft: draft.id })">
            {{ t('Continue draft', 'Reprendre le brouillon') }} · {{ displayRecordId('draft', draft.id) }}
          </NuxtLink>
        </li>
      </ul>
    </template>
    <template v-if="publication.nativeApplications?.length">
      <gcds-heading tag="h2">{{ t('Agency-shared applications', 'Demandes partagées par l’organisme') }}</gcds-heading>
      <ul>
        <li v-for="entry in publication.nativeApplications" :key="entry.id">
          <p>{{ t('Intake reference', 'Référence de la demande') }} {{ displayRecordId('intake', entry.id) }}</p>
          <SubmissionIndicators :state-label="t('Shared by the agency', 'Partagée par l’organisme')"
            :status-label="entry.status?.label[locale]" :colour="entry.status?.colour"
            :terminal-label="entry.status?.terminal ? t('Terminal', 'Final') : undefined" />
          <p>{{ t('Shared on', 'Partagée le') }}
            <time :datetime="entry.sharedAt">{{ new Date(entry.sharedAt).toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'UTC' }) }}</time>
          </p>
        </li>
      </ul>
    </template>
    <ApplicantSubmissionList :target="{ ...target, agencyId: publication.agencyId }" :workspace-path="workspacePath"
      :drafts="financial ? drafts : undefined" />
  </template>
</template>

<style scoped>
.financial-reference { overflow-wrap: anywhere; }
.financial-start { padding: var(--gcds-spacing-300); margin-bottom: var(--gcds-spacing-200); background: #eef0f2; }

.applicant-drafts a { display: inline-flex; align-items: center; min-height: 44px; overflow-wrap: anywhere; }
</style>

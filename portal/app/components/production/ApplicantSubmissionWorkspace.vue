<script setup lang="ts">
import { isOpportunityOpen } from '../../../../shared/opportunityFilters'
import { useOpportunityClock } from '../../../../shared/useOpportunityClock'
import { applicantOrganizations } from '~/domain/applicant-organization'
import { initialChecks } from '~/domain/application-editor'
import ApplicantEligibility from './ApplicantEligibility.vue'
import { displayRecordId } from 'portal-portail-record-ids'
import { allocatedDraftId, agreementCategoryPath, recordPath, applicantEndpoint, applicantStatus, draftSchema, draftSummariesSchema, publicationSchema, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantTarget } from '~/domain/applicant-business'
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
const { data: publication, status, load } = useApplicantResource(() => applicantEndpoint(props.target, 'publication'), publicationSchema)
const bundle = computed(() => publication.value?.bundles.find(item => item.subject === props.target.subject &&
  (!props.formId || item.forms.some(form => form.formId === props.formId))))
const { data: drafts, status: draftStatus, load: reloadDrafts } = useApplicantResource(
  () => bundle.value && !(props.target.subject === 'application' && publication.value?.subjectRole === 'viewer') ? applicantEndpoint(props.target, 'drafts') : undefined,
  draftSummariesSchema,
)
const organizations = inject(applicantOrganizations)
const application = computed(() => props.target.subject === 'application')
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
const { starting, startError, runStart } = useDraftStart(() => JSON.stringify([
  applicantEndpoint(props.target, 'drafts'), props.workspacePath, props.formId, props.draftId,
  publication.value?.agencyId, publication.value?.publicationId,
]))
const query = computed(() => ({
  organization: props.target.organizationId,
  ...(publication.value?.agencyId ? { agency: publication.value.agencyId } : {}),
}))
const now = useOpportunityClock(() => application.value && publication.value ? [publication.value] : [])
const isOpen = computed(() => {
  const context = publication.value?.context
  return context && isOpportunityOpen(context, application.value ? now.value : Date.now())
})

async function start(eligible?: boolean) {
  const checks = application.value ? initialChecks(eligible, organizations?.data.value?.find(item => item.id === props.target.organizationId)?.name) : undefined
  if (application.value && (!checks || publication.value?.intakePaused || !isOpen.value)) return
  if (!publication.value || !bundle.value || starting.value) return
  const target = { ...props.target, agencyId: publication.value.agencyId }
  const body = {
    ...(checks ? { applicationChecks: checks } : {}),
    expectedRevision: 0, publicationId: publication.value.publicationId,
    forms: bundle.value.forms.map(({ formId }) => ({ formId, answers: {} })),
  }
  await runStart({
    allocate: async () => allocatedDraftId.parse(await $fetch<unknown>(applicantEndpoint(target, 'drafts'), { method: 'POST', body: {} })).id,
    save: id => $fetch<unknown>(applicantEndpoint(target, `drafts/${id}`), { method: 'PUT', body }).then(draftSchema.parse),
    conflict: error => applicantStatus(error) === 409,
    recover: id => $fetch<unknown>(applicantEndpoint(target, `drafts/${id}`)).then(draftSchema.parse),
    open: async draft => navigateTo(portalPath(props.workspacePath, { ...query.value, draft })),
  })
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
  <ApplicantResourceNotice v-else-if="application && draftId && (publication.subjectRole === 'viewer' || draftStatus === 'unavailable')" state="unavailable" />
  <ApplicantResourceNotice v-else-if="application && draftId && draftStatus !== 'ready'" :state="draftStatus" @retry="reloadDrafts" />
  <ApplicantSubmissionDraft v-else-if="draftId && bundle" :key="draftId" :closed="application && !isOpen" :summary="drafts?.find(item => item.id === draftId)" :publication="publication" :bundle="bundle"
    :target="{ ...target, agencyId: publication.agencyId }" :workspace-path="workspacePath" :draft-id="draftId" />
  <template v-else>
    <gcds-heading v-if="financial" tag="h2" margin-top="0">{{ subjectLabel(target.subject) }}</gcds-heading>
    <template v-if="application && bundle">
      <p v-if="publication.intakePaused" role="status">{{ t('Applications are paused. Your saved work is still available.', 'La réception des demandes est suspendue. Vos brouillons restent accessibles.') }}</p>
      <p v-else-if="!isOpen">{{ t('The application window is closed.', 'La période de demande est fermée.') }}</p>
      <p v-else-if="publication.subjectRole === 'viewer' || draftStatus === 'unavailable'">{{ t('You have read-only access.', 'Vous avez un accès en lecture seule.') }}</p>
      <ApplicantResourceNotice v-else-if="draftStatus !== 'ready'" :state="draftStatus" @retry="reloadDrafts" />
      <ApplicantEligibility v-else-if="!drafts?.length && !publication.atCapacity" :publication="publication" :pending="starting" @answer="start" />
      <p v-else-if="publication.atCapacity">{{ t('This opportunity has reached its application limit.', 'La limite de demandes pour cette possibilité est atteinte.') }}</p>
    </template>
    <div v-else-if="bundle && (!financial || draftStatus === 'ready')" :class="financial ? 'financial-start' : 'funding-actions'">
      <template v-if="financial && isOpen && !publication.atCapacity">
        <gcds-heading tag="h3" margin-top="0" margin-bottom="100">{{ claim ? t('New claim', 'Nouvelle demande de remboursement') : t('New forecast', 'Nouvelle prévision') }}</gcds-heading>
        <gcds-text size="small" margin-bottom="100">{{ claim ? t('Report expenses for this agreement.', 'Déclarez les dépenses de cette entente.') : t('Estimate expenses for this agreement.', 'Estimez les dépenses de cette entente.') }}</gcds-text>
      </template>
      <gcds-button v-if="isOpen && !publication.atCapacity && draftStatus === 'ready'" :lang="locale" :size="financial ? 'small' : undefined" :disabled="starting" @gcdsClick="start()">{{ startLabel }}</gcds-button>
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
            {{ application && (!isOpen || publication.intakePaused) ? t('View draft', 'Voir le brouillon') : t('Continue draft', 'Reprendre le brouillon') }} · {{ displayRecordId('draft', draft.id) }}
          </NuxtLink>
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

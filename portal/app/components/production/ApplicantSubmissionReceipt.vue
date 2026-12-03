<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { submissionRecordKind, submissionStateLabels, applicantEndpoint, answersByForm, receiptSchema, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantTarget } from '~/domain/applicant-business'
import ApplicantFormFields from './ApplicantFormFields.vue'
import SubmissionIndicators from '../../../../shared/components/SubmissionIndicators.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'
import ApplicantSubmissionFollowUps from './ApplicantSubmissionFollowUps.vue'

const props = defineProps<{
  target: ApplicantTarget
  workspacePath: string
  submissionId: string
  revision?: string
}>()
const { t, locale, portalPath } = usePortalLocale()
const subjectLabel = useApplicantSubjectLabels()
const endpoint = applicantEndpoint(props.target, `submissions/${encodeURIComponent(props.submissionId)}`,
  props.revision ? { revision: props.revision } : {})
const { data: receipt, status, load } = useApplicantResource(endpoint, receiptSchema)
const withdrawing = ref(false)
const withdrawalFailed = ref(false)

async function withdraw() {
  if (!receipt.value || withdrawing.value || !window.confirm(t('Withdraw this submission?', 'Retirer cette soumission?'))) return
  withdrawing.value = true
  withdrawalFailed.value = false
  try {
    receipt.value = receiptSchema.parse(await $fetch(applicantEndpoint(props.target,
      `submissions/${encodeURIComponent(props.submissionId)}/withdraw`), {
      method: 'POST', body: { expectedRevision: receipt.value.revision },
    }))
  } catch {
    withdrawalFailed.value = true
  } finally {
    withdrawing.value = false
  }
}

const answers = computed(() => answersByForm(receipt.value?.items ?? []))
</script>

<template>
  <DemoPageHeading :title="receipt?.context.title[locale] ?? subjectLabel(target.subject)"
    :description="receipt ? subjectLabel(target.subject) : undefined" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <template v-else-if="receipt">
    <gcds-notice :lang="locale" notice-role="success" notice-title-tag="h2"
      :notice-title="t('Submission received', 'Soumission reçue')">
      <p>{{ t('Submission ID', 'Identifiant de soumission') }} <strong class="receipt-id">{{ displayRecordId(submissionRecordKind(target.subject), receipt.submissionId) }}</strong></p>
      <p v-if="target.subject === 'application' && receipt.nativeId">{{ t('Intake reference', 'Référence de la demande') }} <strong>{{ displayRecordId('intake', receipt.nativeId) }}</strong></p>
      <p>{{ t('Revision', 'Version') }} {{ receipt.revision }}</p>
      <p><time :datetime="receipt.submittedAt">{{ new Date(receipt.submittedAt).toLocaleString(locale) }}</time></p>
    </gcds-notice>
    <SubmissionIndicators :state-label="submissionStateLabels[receipt.submissionState][locale]"
      :badge-caption="t('Agency status:', 'Statut de l’organisme :')"
      :badge-label="receipt.statusBadge?.label[locale]" :badge-colour="receipt.statusBadge?.colour"
      :status-label="receipt.status?.label[locale]" :colour="receipt.status?.colour"
      :pending-label="receipt.requestsPending ? t('Requests pending', 'Demandes en attente') : undefined"
      :terminal-label="receipt.terminal ? t('Terminal', 'Final') : undefined" />
    <gcds-button v-if="!receipt.terminal && !revision" :lang="locale" button-role="secondary" :disabled="withdrawing" @gcdsClick="withdraw">
      {{ t('Withdraw submission', 'Retirer la soumission') }}
    </gcds-button>
    <p v-if="withdrawalFailed" role="alert">{{ t('The submission could not be withdrawn.', 'La soumission n’a pas pu être retirée.') }}</p>
    <ApplicantSubmissionFollowUps v-if="target.subject === 'claim' || target.subject === 'forecast'"
      :target="target" :receipt="receipt" @changed="load" :workspace-path="workspacePath" />
    <gcds-heading tag="h2">{{ t('Submitted answers', 'Réponses soumises') }}</gcds-heading>
    <ApplicantFormFields :forms="receipt.items" :model-value="answers" readonly />
    <NuxtLink :to="portalPath(workspacePath, { organization: target.organizationId, ...(target.agencyId ? { agency: target.agencyId } : {}) })">
      {{ t('Back to submissions', 'Retour aux dossiers') }}
    </NuxtLink>
  </template>
</template>

<style scoped>
.receipt-id { overflow-wrap: anywhere; }
</style>

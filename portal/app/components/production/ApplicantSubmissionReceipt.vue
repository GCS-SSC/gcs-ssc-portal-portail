<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { applicantEndpoint, answersByForm, receiptSchema, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantTarget } from '~/domain/applicant-business'
import ApplicantFormFields from './ApplicantFormFields.vue'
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
const answers = computed(() => answersByForm(receipt.value?.items ?? []))
</script>

<template>
  <DemoPageHeading :title="receipt?.context.title[locale] ?? subjectLabel(target.subject)"
    :description="receipt ? subjectLabel(target.subject) : undefined" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <template v-else-if="receipt">
    <gcds-notice :lang="locale" notice-role="success" notice-title-tag="h2"
      :notice-title="t('Submission received', 'Soumission reçue')">
      <p>{{ t('Submission ID', 'Identifiant de soumission') }} <strong class="receipt-id">{{ displayRecordId('submission', receipt.submissionId) }}</strong></p>
      <p>{{ t('Revision', 'Version') }} {{ receipt.revision }}</p>
      <p><time :datetime="receipt.submittedAt">{{ new Date(receipt.submittedAt).toLocaleString(locale) }}</time></p>
    </gcds-notice>
    <ApplicantSubmissionFollowUps v-if="target.subject === 'claim' || target.subject === 'forecast'"
      :target="target" :receipt="receipt" :workspace-path="workspacePath" />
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

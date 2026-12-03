<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { submissionRecordKind, submissionStateLabels, applicantEndpoint, receiptsSchema } from '~/domain/applicant-business'
import type { ApplicantTarget } from '~/domain/applicant-business'
import SubmissionIndicators from '../../../../shared/components/SubmissionIndicators.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{ target: ApplicantTarget; workspacePath: string }>()
const { t, locale, portalPath } = usePortalLocale()
const { data, status, load } = useApplicantResource(applicantEndpoint(props.target, 'submissions'), receiptsSchema)
</script>

<template>
  <gcds-heading tag="h2">{{ t('Submitted records', 'Dossiers soumis') }}</gcds-heading>
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <ul v-else-if="data?.length" class="applicant-submission-list">
    <li v-for="receipt in data" :key="receipt.submissionId">
      <NuxtLink :to="portalPath(workspacePath, {
        organization: target.organizationId,
        ...(target.agencyId ? { agency: target.agencyId } : {}),
        submission: receipt.submissionId
      })">{{ displayRecordId(submissionRecordKind(target.subject), receipt.submissionId) }}</NuxtLink>
      <SubmissionIndicators :state-label="submissionStateLabels[receipt.submissionState][locale]"
        :badge-caption="t('Agency status:', 'Statut de l’organisme :')"
        :badge-label="receipt.statusBadge?.label[locale]" :badge-colour="receipt.statusBadge?.colour"
        :status-label="receipt.status?.label[locale]" :colour="receipt.status?.colour"
        :pending-label="receipt.requestsPending ? t('Requests pending', 'Demandes en attente') : undefined"
        :terminal-label="receipt.terminal ? t('Terminal', 'Final') : undefined" />
      <p>{{ t('Submitted', 'Soumis le') }} <time :datetime="receipt.submittedAt">{{ new Date(receipt.submittedAt).toLocaleString(locale) }}</time></p>
    </li>
  </ul>
  <p v-else>{{ t('There are no submitted records.', 'Aucun dossier n’a été soumis.') }}</p>
</template>

<style scoped>
.applicant-submission-list { overflow-wrap: anywhere; }
.applicant-submission-list a { display: inline-flex; align-items: center; min-height: 44px; }
</style>

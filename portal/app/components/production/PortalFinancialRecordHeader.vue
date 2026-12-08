<script setup lang="ts">
import type { ApplicantPublication } from '~/domain/applicant-business'
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { submissionStateLabels } from '~/domain/applicant-business'

const props = defineProps<{
  subject: 'claim' | 'forecast'
  agreement: { id: string; title: { en: string; fr: string }; number?: string }
  organizationId: string
  agencyId?: string
  role?: ApplicantPublication['subjectRole']
  state?: keyof typeof submissionStateLabels
  revision?: number
  recordId?: string
}>()
const { locale, portalPath, t } = usePortalLocale()
const agreementPath = computed(() => portalPath('/agreements/' + encodeURIComponent(props.agreement.id), {
  organization: props.organizationId, ...(props.agencyId ? { agency: props.agencyId } : {}),
}))
const subjectTitle = computed(() => props.subject === 'claim' ? t('Claim', 'Demande de remboursement') : t('Forecast', 'Prévision'))
const roleLabel = computed(() => props.role && ({
  manager: t('Manager', 'Gestionnaire'),
  contributor: t('Contributor', 'Contributeur'),
  viewer: t('Viewer', 'Lecture seule'),
})[props.role])
const tone = computed(() => props.state === 'submitted' ? 'success' : props.state === 'withdrawn' ? 'withdrawn' : props.state === 'draft' ? 'draft' : 'info')
</script>

<template>
  <DemoPageHeading :title="subjectTitle" />
  <div class="claim-identity">
    <p><NuxtLink :to="agreementPath">{{ agreement.title[locale] }}</NuxtLink>
      <span>{{ agreement.number ?? displayRecordId('agreement', agreement.id) }}</span>
    </p>
    <p v-if="roleLabel">{{ subject === 'forecast' ? t('Planning and outlook', 'Planification et perspectives') : t('Project delivery', 'Livraison du projet') }} · {{ roleLabel }}</p>
    <p v-if="recordId">{{ t('Record ID', 'Identifiant du dossier') }} · {{ displayRecordId(subject, recordId) }}</p>
    <div v-if="state" class="claim-status-line">
      <span class="claim-status" :class="tone">{{ submissionStateLabels[state][locale] }}</span>
      <strong v-if="revision && state !== 'draft'">{{ t('Version', 'Version') }} {{ revision }}</strong>
    </div>
  </div>
</template>

<style src="../../assets/css/submission.css"></style>

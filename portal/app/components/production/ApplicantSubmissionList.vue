<script setup lang="ts">
import { readClaimAnswer } from '@gcs-ssc-portal-portail/forms'
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { submissionRecordKind, submissionStateLabels, applicantEndpoint, receiptsSchema } from '~/domain/applicant-business'
import type { ApplicantTarget, DraftSummary } from '~/domain/applicant-business'
import SubmissionIndicators from '../../../../shared/components/SubmissionIndicators.vue'
import PortalAgreementRecord from './PortalAgreementRecord.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{ target: ApplicantTarget; workspacePath: string; drafts?: DraftSummary[] }>()
const { t, locale, portalPath } = usePortalLocale()
const { data, status, load } = useApplicantResource(applicantEndpoint(props.target, 'submissions'), receiptsSchema)
const financial = computed(() => props.target.subject === 'claim' || props.target.subject === 'forecast')
const claim = computed(() => props.target.subject === 'claim')
const query = computed(() => ({ organization: props.target.organizationId, ...(props.target.agencyId ? { agency: props.target.agencyId } : {}) }))
function financialDetails(reference: string, details: NonNullable<DraftSummary['financial']>) {
  const [year, month] = details.fiscalStart.split('-').map(Number)
  if (year === undefined || month === undefined) return { title: reference }
  const endYear = new Date(Date.UTC(year, month + 10, 1)).getUTCFullYear()
  const fiscalYear = year === endYear ? String(year) : `${year}-${endYear}`
  if (!details.reporting) return { title: `${reference}: ${fiscalYear} (Version ${details.version})` }
  const { start, end } = details.reporting
  if (end < start) return { title: `${reference} (${fiscalYear})` }
  const months = new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { month: 'short', timeZone: 'UTC' })
  const dates = new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeZone: 'UTC' })
  const from = new Date(Date.UTC(year, month - 1 + start, 1))
  const lastMonth = new Date(Date.UTC(year, month - 1 + end, 1))
  const to = new Date(Date.UTC(year, month + end, 0))
  const monthLabel = (date: Date) => months.format(date).replace(/\.$/, '').toLocaleUpperCase(locale.value)
  return {
    title: `${reference}: ${monthLabel(from)}-${monthLabel(lastMonth)} (${fiscalYear})`,
    period: `${dates.format(from)} – ${dates.format(to)}`,
  }
}
function receiptDetails(receipt: ReturnType<typeof receiptsSchema.parse>[number]) {
  const reference = displayRecordId(submissionRecordKind(props.target.subject), receipt.submissionId)
  for (const item of receipt.items) {
    for (const question of item.definition.questions) {
      if (question.type !== props.target.subject || (question.type !== 'claim' && question.type !== 'forecast')) continue
      const claim = question.type === 'claim' ? readClaimAnswer(item.answers[question.id] ?? '') : null
      if (question.type === 'claim' && !claim) return { title: reference }
      return financialDetails(reference, {
        fiscalStart: question.config.periodStart, version: receipt.revision, savedAt: null,
        ...(claim && { reporting: { start: claim.periodStart, end: claim.periodEnd } }),
      })
    }
  }
  return { title: reference }
}
const records = computed(() => [
  ...(props.drafts ?? []).map(draft => {
    const reference = displayRecordId('draft', draft.id)
    return {
      key: 'draft-' + draft.id, details: draft.financial ? financialDetails(reference, draft.financial) : { title: reference },
      to: portalPath(props.workspacePath, { ...query.value, draft: draft.id }),
      date: draft.financial?.savedAt, state: 'draft' as const, receipt: undefined,
    }
  }),
  ...(data.value ?? []).map(receipt => ({
    key: 'receipt-' + receipt.submissionId, details: receiptDetails(receipt),
    to: portalPath(props.workspacePath, { ...query.value, submission: receipt.submissionId }),
    date: receipt.submittedAt, state: receipt.submissionState, receipt,
  })),
])
const cards = computed(() => records.value.map(record => {
  const { receipt } = record
  const draft = record.state === 'draft'
  const accepted = receipt?.status?.colour === 'green' && receipt.terminal && record.state === 'submitted'
  const complete = receipt?.terminal || record.state === 'withdrawn' || record.state === 'cancelled'
  const organizationActs = draft || receipt?.requestsPending
  const next = complete ? t('Complete', 'Terminé')
    : organizationActs ? t('Your organization has the next action', 'Votre organisation doit agir')
      : t('Back office has the next action', 'L’équipe de traitement doit agir')
  const date = record.date ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(record.date)) : ''
  const updated = date ? `${t('Updated', 'Mis à jour le')} ${date}` : ''
  const note = draft ? (record.details.period && updated ? updated : t('Continue preparing this draft.', 'Poursuivez la préparation de ce brouillon.'))
    : receipt?.requestsPending ? t('Review the agency’s outstanding requests.', 'Consultez les demandes en attente de l’organisme.')
      : t(`Revision ${receipt?.revision ?? 1} received.`, `Révision ${receipt?.revision ?? 1} reçue.`)
  return {
    key: record.key, title: record.details.title, status: (receipt?.statusBadge ?? receipt?.status)?.label[locale.value] ?? submissionStateLabels[record.state][locale.value],
    accepted, draft, next, note,
    metadata: record.details.period ?? updated,
    viewLabel: draft ? t('Resume draft', 'Reprendre le brouillon') : t('View submission', 'Voir la soumission'),
    to: record.to,
  }
}))
</script>

<template>
  <gcds-heading v-if="financial" tag="h3" margin-top="0">
    {{ claim ? t('Claims in progress and completed', 'Demandes en cours et terminées') : t('Forecasts in progress and completed', 'Prévisions en cours et terminées') }}
  </gcds-heading>
  <gcds-heading v-else tag="h2">{{ t('Submitted records', 'Dossiers soumis') }}</gcds-heading>
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <ul v-if="financial && cards.length" class="financial-history">
    <li v-for="card in cards" :key="card.key"><PortalAgreementRecord v-bind="card" /></li>
  </ul>
  <ul v-else-if="records.length" class="applicant-submission-list">
    <li v-for="record in records" :key="record.key">
      <NuxtLink :to="record.to">{{ record.details.title }}</NuxtLink>
      <SubmissionIndicators :state-label="submissionStateLabels[record.state][locale]"
        :badge-caption="t('Agency status:', 'Statut de l’organisme :')"
        :badge-label="record.receipt?.statusBadge?.label[locale]" :badge-colour="record.receipt?.statusBadge?.colour"
        :status-label="record.receipt?.status?.label[locale]" :colour="record.receipt?.status?.colour"
        :pending-label="record.receipt?.requestsPending ? t('Requests pending', 'Demandes en attente') : undefined"
        :terminal-label="record.receipt?.terminal ? t('Terminal', 'Final') : undefined" />
      <p v-if="record.date">
        {{ record.state === 'draft' ? t('Saved', 'Enregistré le') : t('Submitted', 'Soumis le') }}
        <time :datetime="record.date">{{ new Date(record.date).toLocaleDateString(locale) }}</time>
      </p>
    </li>
  </ul>
  <p v-else-if="status === 'ready'">{{ financial
    ? t('No financial records yet.', 'Aucun dossier financier pour le moment.')
    : t('There are no submitted records.', 'Aucun dossier n’a été soumis.') }}</p>
</template>

<style scoped>
.applicant-submission-list { overflow-wrap: anywhere; }
.applicant-submission-list a { display: inline-flex; align-items: center; min-height: 44px; }
</style>

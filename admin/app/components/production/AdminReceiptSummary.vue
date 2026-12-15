<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import { receiptReference } from '~/domain/receiptReview'
import type { ReceiptSummary } from '~/domain/receiptReview'
import { productionCopy } from '~/locales/production'
import SubmissionIndicators from '../../../../shared/components/SubmissionIndicators.vue'

defineProps<{ receipt: ReceiptSummary; inDialog?: boolean }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const stateLabels = {
  submitted: { en: 'Submitted', fr: 'Soumis' }, withdrawn: { en: 'Withdrawn', fr: 'Retiré' },
  cancelled: { en: 'Cancelled', fr: 'Annulé' },
}
</script>

<template>
  <p>
    <strong>{{ receipt.organizationName }}</strong> · {{ displayRecordId('organization', receipt.organizationId) }}<br>
    {{ receipt.contextTitle[locale] }} · {{ displayRecordId(receipt.subject === 'application' ? 'opportunity' : 'record', receipt.contextId) }}<br>
    {{ copy[receipt.subject] }} · <template v-if="!inDialog">{{ receiptReference(receipt) }} · </template>
    {{ copy.revision }} {{ receipt.revision }} ·
    <time :datetime="receipt.submittedAt">{{ new Date(receipt.submittedAt).toLocaleString(locale + '-CA', {
      dateStyle: 'medium', timeStyle: 'short',
    }) }}</time>
  </p>
  <SubmissionIndicators :state-label="stateLabels[receipt.submissionState][locale]"
    :status-label="receipt.status?.label[locale]" :colour="receipt.status?.colour"
    :pending-label="receipt.requestsPending ? (locale === 'fr' ? 'Demandes en attente' : 'Requests pending') : undefined"
    :terminal-label="receipt.terminal ? (locale === 'fr' ? 'Final' : 'Terminal') : undefined" />
</template>

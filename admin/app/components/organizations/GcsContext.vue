<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { computed } from 'vue'
import type { GcsAgreementId, OrganizationDetail } from '~/domain/organizations'
import { organizationCopy } from '~/locales/organizations'

const props = defineProps<{ detail: Extract<OrganizationDetail, { kind: 'found' }> }>()
const { locale } = useLocale()
const messages = computed(() => organizationCopy(locale.value))
const financialSections = computed(() => [
  { key: 'claim', title: messages.value.claims, records: props.detail.claims },
  { key: 'forecast', title: messages.value.forecasts, records: props.detail.forecasts },
] as const)

function amount(amountMinor: number) {
  return new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD' }).format(amountMinor / 100)
}

function agreementLabel(agreementId: GcsAgreementId) {
  const agreement = props.detail.agreements.find(candidate => candidate.id === agreementId)
  return agreement ? `${agreement.reference} — ${agreement.title[locale.value]}` : displayRecordId('agreement', agreementId)
}
</script>

<template>
  <div>
    <p v-if="!detail.gcsOrganization">{{ messages.notLinkedContext }}</p>
    <template v-else>
      <p class="prose">{{ messages.sourceReadOnly }}</p>
      <p v-if="!detail.agreements.length">{{ messages.noContext }}</p>
      <template v-else>
        <section class="source-section">
          <h3>{{ messages.agreements }} ({{ detail.agreements.length }})</h3>
          <ul class="source-list">
            <li v-for="agreement in detail.agreements" :key="agreement.id">
              <h4>{{ agreement.title[locale] }}</h4>
              <p>{{ agreement.reference }} · {{ agreement.status[locale] }}</p>
              <p class="source-amount">{{ messages.amount }}: {{ amount(agreement.amountMinor) }} <span class="muted">CAD</span></p>
              <p class="record-id"><span class="visually-hidden">{{ messages.sourceId }}: </span>{{ displayRecordId('agreement', agreement.id) }}</p>
            </li>
          </ul>
        </section>
        <section v-for="section in financialSections" :key="section.key" class="source-section">
          <h3>{{ section.title }} ({{ section.records.length }})</h3>
          <ul v-if="section.records.length" class="source-list">
            <li v-for="record in section.records" :key="record.id">
              <h4>{{ record.title[locale] }}</h4>
              <p>{{ record.reference }} · {{ record.status[locale] }}</p>
              <p class="muted">{{ messages.agreement }}: {{ agreementLabel(record.agreementId) }}</p>
              <p class="source-amount">{{ messages.amount }}: {{ amount(record.amountMinor) }} <span class="muted">CAD</span></p>
              <p class="record-id"><span class="visually-hidden">{{ messages.sourceId }}: </span>{{ displayRecordId(section.key, record.id) }}</p>
            </li>
          </ul>
          <p v-else class="muted">{{ messages.noRecords }}</p>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.prose { max-width: 65ch; }
.source-section + .source-section { margin-block-start: 1.75rem; }
.source-section h3 { font-size: 1.25rem; }
.source-list { padding: 0; margin: 0; list-style: none; }
.source-list > li { border-bottom: 1px solid #e3e5e7; padding-block: .75rem 1rem; }
.source-list > li:first-child { padding-block-start: 0; }
.source-list h4 { font-size: 1.15rem; margin-block: 0 .4rem; }
.source-list p { margin-block: 0 .35rem; overflow-wrap: anywhere; }
.source-amount { font-variant-numeric: tabular-nums; }
.muted, .record-id { color: #555; }
.record-id { font-size: .88em; }
.visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>

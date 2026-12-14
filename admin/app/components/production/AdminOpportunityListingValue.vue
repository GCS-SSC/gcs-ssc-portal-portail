<script setup lang="ts">
import { resolveQuestionnaires } from '~/domain/applicationBuilder'
import { applicationDestination } from '~/domain/opportunityAudience'
import { displayRecordId } from 'portal-portail-record-ids'
import type { ListingTaskKey } from '../../../../shared/opportunitySetup'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import { currentPublications } from '~/domain/production'
import type { AgencyRecords } from '~/domain/production'
import { listingValue } from '~/domain/opportunityListing'
import type { ListingOpportunity } from '~/domain/opportunityListing'
import { listingCopy } from '~/locales/opportunityListing'

const props = defineProps<{
  opportunity: ListingOpportunity; field: ListingTaskKey; locale: 'en' | 'fr'
  setup: ApplicationSetup; records: AgencyRecords; agencyId?: string
}>()
const copy = computed(() => listingCopy[props.locale])
const info = computed(() => props.opportunity.context.information)
const destination = computed(() => {
  const id = displayRecordId('opportunity', props.opportunity.id)
  return props.locale === 'en' ? '/en/funding/' + id + '/apply' : '/fr/financement/' + id + '/presenter-une-demande'
})
const forms = computed(() => resolveQuestionnaires(props.setup.forms, props.records))
const audiences = computed(() => {
  const agency = props.agencyId
  if (!agency || props.field !== 'destination') return []
  return currentPublications(props.records.publications, props.opportunity.id).map(({ payload: { organizationId } }) => ({
    id: organizationId, name: props.records.organizations.find(item => item.id === organizationId)?.name
      ?? displayRecordId('organization', organizationId),
    path: applicationDestination(agency, props.opportunity.id, organizationId, props.locale),
  }))
})
</script>

<template>
  <div class="listing-value" :lang="locale">
    <template v-if="field === 'destination'">
      <template v-if="forms.length">
        <ul v-if="audiences.length">
          <li v-for="audience in audiences" :key="audience.id">{{ audience.name }} · <code>{{ audience.path }}</code></li>
        </ul>
        <p v-else>{{ destination }}</p>
        <ol>
          <li v-for="(pin, index) in setup.forms" :key="pin.formId">
            {{ forms[index]?.definition.title[locale] ?? copy.missing }} · {{ displayRecordId('form', pin.formId) }} · {{ copy.revision }} {{ pin.revision }}
          </li>
        </ol>
      </template>
      <p v-else>{{ copy.missing }}</p>
    </template>
    <p v-else-if="field === 'support' && info?.supportSkipped">{{ copy.skipped }}</p>
    <p v-else>{{ listingValue(opportunity, field, locale) ?? copy.missing }}</p>
    <template v-if="field === 'instructions'">
      <ul v-if="info?.links?.length">
        <li v-for="(link, index) in info.links" :key="index"><a :href="link.url">{{ link.label[locale] }}</a></li>
      </ul>
      <p>{{ copy.contact }} · {{ opportunity.context.supportEmail }}</p>
    </template>
  </div>
</template>

<style scoped>
.listing-value { overflow-wrap: anywhere; white-space: pre-line; max-width: var(--gcds-text-character-limit); }
</style>

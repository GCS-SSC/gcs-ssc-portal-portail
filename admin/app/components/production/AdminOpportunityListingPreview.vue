<script setup lang="ts">
import { usePreviewLanguage } from '~/domain/opportunityWorkspace'
import type { ListingTaskKey } from '../../../../shared/opportunitySetup'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import type { AgencyRecords } from '~/domain/production'
import { listingValue } from '~/domain/opportunityListing'
import type { ListingOpportunity } from '~/domain/opportunityListing'
import { listingCopy } from '~/locales/opportunityListing'
import AdminOpportunityListingValue from './AdminOpportunityListingValue.vue'

const props = defineProps<{ opportunity: ListingOpportunity; setup: ApplicationSetup; records: AgencyRecords }>()
const emit = defineEmits<{ apply: [] }>()
const { locale } = useLocale()
const route = useRoute()
const language = usePreviewLanguage()
const copy = computed(() => listingCopy[language.value])
const sections: ListingTaskKey[][] = [
  ['summary', 'description', 'funder', 'totalCents', 'minimumCents', 'maximumCents'],
  ['eligibility', 'applicants', 'regions'], ['objectives'], ['opensAt', 'closesAt', 'relevantDates'],
  ['instructions', 'destination'], ['support'],
]
const tabs = computed(() => sections.map((fields, index) => ({
  id: String(index), label: copy.value.tabs[index] ?? '', fields,
  to: { query: { ...route.query, listingTab: String(index) } },
})))
const current = computed(() => tabs.value.find(tab => tab.id === route.query.listingTab) ?? tabs.value[0])
const facts = computed(() => {
  const items: [string, string][] = []
  for (const field of ['funder', 'regions', 'applicants', 'maximumCents', 'closesAt'] as const) {
    items.push([copy.value[field], listingValue(props.opportunity, field, language.value) ?? copy.value.missing])
  }
  return items
})
</script>

<template>
  <p>{{ listingCopy[locale].test }}</p>
  <gcds-button :lang="language" button-role="secondary" @gcdsClick="language = language === 'en' ? 'fr' : 'en'">{{ copy.language }}</gcds-button>
  <div :lang="language" class="preview">
    <h3>{{ copy.result }}</h3>
    <CatalogueResult :title="opportunity.context.title[language]" :description="listingValue(opportunity, 'summary', language) ?? copy.missing" :facts="facts" />
    <h3>{{ opportunity.context.title[language] }}</h3>
    <div class="intro">
      <div>
        <p>{{ listingValue(opportunity, 'summary', language) ?? copy.missing }}</p>
        <p v-for="date in (['opensAt', 'closesAt'] as const)" :key="date"><strong>{{ copy[date] }}</strong> {{ listingValue(opportunity, date, language) ?? copy.missing }}</p>
        <gcds-button v-if="setup.forms.length" :lang="language" @gcdsClick="emit('apply')">{{ copy.apply }}</gcds-button>
        <p v-else>{{ copy.destination }} · {{ copy.missing }}</p>
      </div>
      <aside>
        <h4>{{ copy.glance }}</h4>
        <p>{{ listingValue(opportunity, 'maximumCents', language) ?? copy.missing }}</p>
      </aside>
    </div>
    <FundingTabs v-if="current" :label="copy.info" :items="tabs" :current="current.id">
      <h3>{{ current.label }}</h3>
      <div v-for="field in current.fields" :key="field">
        <h4 v-if="copy[field] !== current.label">{{ copy[field] }}</h4>
        <AdminOpportunityListingValue :field="field" :opportunity="opportunity" :locale="language" :setup="setup" :records="records" />
      </div>
    </FundingTabs>
  </div>
</template>

<style scoped>
.preview { overflow-wrap: anywhere; }
.intro { display: grid; gap: 1.5rem; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }
aside { border-top: .25rem solid var(--gcds-text-primary); padding: 1rem; background: var(--gcds-bg-light); }
@media (width < 48rem) { .intro { grid-template-columns: minmax(0, 1fr); } }
</style>

<script setup lang="ts">
import type { z } from 'zod'
import { displayRecordId } from 'portal-portail-record-ids'
import type { AgencyRecords, sharedOpportunity } from '~/domain/production'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import type { OpportunitySection, OpportunityTab } from '~/domain/opportunityNavigation'
import { delegationPath } from '~/domain/agencyAccess'
import { currentPublications } from '~/domain/production'
import { listingTasks } from '../../../../shared/opportunitySetup'
import { opportunityOverview } from '~/locales/opportunityOverview'
import { listingCopy } from '~/locales/opportunityListing'
import { productionCopy } from '~/locales/production'
import { audienceCopy } from '~/locales/opportunityAudience'
import { reportCopy } from '~/locales/opportunityReports'
import FundingTabs from '../../../../shared/components/FundingTabs.vue'
import AdminApplicationOverview from './AdminApplicationOverview.vue'
import AdminOpportunityAudience from './AdminOpportunityAudience.vue'
import AdminOpportunityReports from './AdminOpportunityReports.vue'

const { streamLabel, tab, ...props } = defineProps<{
  tab: OpportunityTab
  agencyId: string
  opportunity: z.infer<typeof sharedOpportunity>
  writable: boolean
  records: AgencyRecords
  setup: ApplicationSetup
  streamLabel: (id: string) => string
}>()
const emit = defineEmits<{
  edit: [field: string]
  navigate: [section: OpportunitySection, task?: string]
  review: [organizationId: string]
}>()
const { locale, localePath } = useLocale()
const { profile } = useAdminProduction()
const copy = computed(() => opportunityOverview[locale.value])
const listing = computed(() => listingCopy[locale.value])
const route = useRoute()
const tabs = computed(() => [
  { id: 'listing', label: copy.value.listing },
  { id: 'application', label: copy.value.application },
  { id: 'audience', label: audienceCopy[locale.value].title },
  { id: 'activity', label: reportCopy[locale.value].title },
].map(item => ({
  ...item, to: { query: { ...route.query, tab: item.id === 'listing' ? undefined : item.id } },
})))
const context = computed(() => props.opportunity.context)
const summary = computed(() => [
  { field: 'en', label: copy.value.name, value: context.value.title[locale.value] },
  { field: 'businessReference', label: copy.value.businessReference, value: context.value.businessReference },
  { field: 'supportEmail', label: copy.value.supportEmail, value: context.value.supportEmail },
  { field: 'streams', label: productionCopy[locale.value].opportunityStreams,
    value: context.value.streams.map(stream => streamLabel(stream.id) || stream.title[locale.value]).join(', ') },
])
const tasks = computed(() => listingTasks(context.value, props.setup.forms.length > 0))
const next = computed(() => tasks.value.find(task => task.status !== 'complete'))
const started = computed(() => tasks.value.some(task => task.key !== 'destination' && task.status !== 'empty'))
const published = computed(() => currentPublications(props.records.publications, props.opportunity.id))
const liveListing = computed(() => published.value.some(entry => entry.payload.contextRevision === props.opportunity.revision))
function date(value: string) {
  return new Date(value).toLocaleString(locale.value + '-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'
}
</script>

<template>
  <section class="opportunity-summary">
    <h2>{{ copy.summary }}</h2>
    <p>ID {{ displayRecordId('opportunity', opportunity.id) }}</p>
    <dl>
      <div v-for="row in summary" :key="row.field">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value }}</dd>
        <dd v-if="writable"><gcds-button :lang="locale" button-role="secondary" size="small"
          :aria-label="listing.change + ' · ' + row.label" @gcdsClick="emit('edit', row.field)">{{ listing.change }}</gcds-button></dd>
      </div>
    </dl>
    <p>{{ copy.roles }}</p>
    <NuxtLink v-if="profile?.isRoot" :to="localePath(delegationPath('roles', agencyId))">{{ copy.access }}</NuxtLink>
  </section>
  <FundingTabs :label="listing.info" :items="tabs" :current="tab">
    <template v-if="tab === 'listing'">
      <h2>{{ copy.listing }}</h2>
      <p>{{ liveListing ? copy.published : published.length ? copy.changes : copy.draft }} · {{ copy.revision }} {{ opportunity.revision }}</p>
      <p>{{ context.opensAt && context.closesAt ? date(context.opensAt) + ' – ' + date(context.closesAt) : copy.unscheduled }}</p>
      <p v-if="opportunity.updatedAt">{{ copy.edited }} {{ date(opportunity.updatedAt) }} · {{ opportunity.updatedBy }}</p>
      <p>{{ tasks.filter(task => task.status === 'complete').length }} / {{ tasks.length }} {{ copy.complete }}</p>
      <p v-if="next">{{ copy.next }} · {{ listing[next.key] }}</p>
      <div class="production-actions">
        <gcds-button :lang="locale" @gcdsClick="emit('navigate', 'listing')">
          {{ !writable ? copy.viewListing : !started ? copy.createListing : next ? copy.continueListing : copy.changeListing }}
        </gcds-button>
        <gcds-button v-if="started" :lang="locale" button-role="secondary" @gcdsClick="emit('navigate', 'listing', 'preview')">{{ listing.preview }}</gcds-button>
      </div>
    </template>
    <AdminApplicationOverview v-else-if="tab === 'application'" :setup="setup" :opportunity="opportunity"
      :records="records" :writable="writable" @navigate="emit('navigate', $event)" />
    <AdminOpportunityAudience v-else-if="tab === 'audience'" v-bind="props" class="overview-detail" :review="false" @review="emit('review', $event)"
      @navigate="(section, task) => emit('navigate', section, task)" />
    <AdminOpportunityReports v-else v-bind="props" class="overview-detail" :detail="false" @navigate="emit('navigate', $event)" />
  </FundingTabs>
</template>

<style scoped>
.opportunity-summary { margin-block-start: 2rem; }
.opportunity-summary, .overview-detail { overflow-wrap: anywhere; }
.overview-detail :deep(h2) { margin-block-start: 0; }
dl > div { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) auto; gap: 1rem; align-items: center; border-bottom: 1px solid #d5d9dd; padding-block: .75rem; }
dt { font-weight: 600; }
dd { margin: 0; }
@media (width < 40em) {
  dl > div { grid-template-columns: minmax(0, 1fr); gap: .5rem; }
}
</style>

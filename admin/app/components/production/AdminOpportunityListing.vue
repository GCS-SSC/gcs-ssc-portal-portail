<script setup lang="ts">
import { listingTasks } from '../../../../shared/opportunitySetup'
import type { ListingTaskKey } from '../../../../shared/opportunitySetup'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import type { AgencyRecords } from '~/domain/production'
import type { ListingOpportunity } from '~/domain/opportunityListing'
import type { OpportunitySection } from '~/domain/opportunityNavigation'
import { listingCopy } from '~/locales/opportunityListing'
import AdminOpportunityListingEditor from './AdminOpportunityListingEditor.vue'
import AdminOpportunityListingPreview from './AdminOpportunityListingPreview.vue'
import AdminOpportunityListingValue from './AdminOpportunityListingValue.vue'

const props = defineProps<{
  agencyId: string; opportunity: ListingOpportunity; writable: boolean
  records: AgencyRecords; setup: ApplicationSetup; task?: string
}>()
const emit = defineEmits<{ refresh: []; navigate: [section: OpportunitySection, task?: string] }>()
const { locale } = useLocale()
const route = useRoute()
const copy = computed(() => listingCopy[locale.value])
const committed = shallowRef<ListingOpportunity>()
const current = computed(() => committed.value && committed.value.id === props.opportunity.id
  && committed.value.revision > props.opportunity.revision ? committed.value : props.opportunity)
const tasks = computed(() => listingTasks(current.value.context, props.setup.forms.length > 0))
const groups = computed(() => copy.value.groups.map((title, index) => ({
  title: (index + 1) + '. ' + title, items: tasks.value.filter(item => item.group === index + 1),
})))
const field = computed(() => tasks.value.find(item => item.key === props.task)?.key)
const review = computed(() => props.task === 'review')
const ready = computed(() => tasks.value.every(item => item.status === 'complete'))
const heading = useTemplateRef('heading')
const saved = ref(false)
function edit(key: ListingTaskKey) {
  return { query: { ...route.query, task: key, returnTo: review.value ? 'review' : undefined } }
}
function back() {
  emit('navigate', 'listing', route.query.returnTo === 'review' ? 'review' : undefined)
}
watch(() => [props.agencyId, props.opportunity.id] as const, ([agency, id], [oldAgency, oldId]) => {
  if (agency === oldAgency && id === oldId) return
  committed.value = undefined
  saved.value = false
})
function afterSave(result: ListingOpportunity) {
  committed.value = result
  saved.value = true
  back()
  emit('refresh')
}
watch(() => props.task, async (task, previous) => {
  if (field.value || task === 'preview') saved.value = false
  await nextTick()
  const opener = previous && document.getElementById('listing-task-' + previous)
  if (opener) {
    const button = opener.shadowRoot?.querySelector('button')
    if (button) button.focus()
    else opener.focus()
  }
  else heading.value?.focus()
})
</script>

<template>
  <section class="listing">
    <h2 ref="heading" tabindex="-1">{{ field ? copy[field] : review ? copy.review : task === 'preview' ? copy.preview : copy.checklist }}</h2>
    <template v-if="task === 'preview'">
      <AdminOpportunityListingPreview :opportunity="current" :setup="setup" :records="records" @apply="emit('navigate', 'preview')" />
      <div><gcds-button :lang="locale" button-role="secondary" @gcdsClick="back">{{ copy.back }}</gcds-button></div>
    </template>
    <template v-else-if="field">
      <AdminOpportunityListingEditor v-if="writable && field !== 'destination'" :key="[agencyId, opportunity.id, field].join('/')"
        :agency-id="agencyId" :opportunity="current" :field="field" @saved="afterSave" @cancel="back" @refresh="emit('refresh')" />
      <template v-else>
        <AdminOpportunityListingValue :agency-id="agencyId" :field="field" :opportunity="current" :locale="locale" :setup="setup" :records="records" />
        <div class="production-actions">
          <gcds-button v-if="field === 'destination' && writable" :lang="locale" @gcdsClick="emit('navigate', 'application')">
            {{ setup.forms.length ? copy.application : copy.create }}
          </gcds-button>
          <gcds-button :lang="locale" button-role="secondary" @gcdsClick="back">{{ copy.back }}</gcds-button>
        </div>
      </template>
    </template>
    <template v-else>
      <p v-if="saved" role="status">{{ copy.saved }}</p>
      <p>{{ review ? ready ? copy.audience : copy.blockers : copy.intro }}</p>
      <div>
        <NuxtLink id="listing-task-preview" :to="{ query: { ...route.query, task: 'preview', returnTo: review ? 'review' : undefined } }">
          {{ copy.preview }}
        </NuxtLink>
      </div>
      <WorkspaceItemGroup v-for="group in groups" :key="group.title" :title="group.title" :items="group.items"
        :item-key="item => item.key" :items-label="copy.tasks" :empty-label="copy.missing">
        <template #item="{ item }">
          <template v-if="review">
            <strong>{{ copy[item.key] }}</strong>
            <AdminOpportunityListingValue :agency-id="agencyId" :field="item.key" :opportunity="current" :locale="locale" :setup="setup" :records="records" />
            <p v-if="item.status !== 'complete'">{{ copy[item.status] }}</p>
          </template>
          <NuxtLink v-else :id="'listing-task-' + item.key" :to="edit(item.key)">{{ copy[item.key] }}</NuxtLink>
        </template>
        <template #item-actions="{ item }">
          <NuxtLink v-if="review && writable" :id="'listing-task-' + item.key" :to="edit(item.key)">
            {{ item.status === 'empty' || (item.key === 'support' && current.context.information?.supportSkipped) ? copy.add : copy.change }}
            {{ copy[item.key] }}
          </NuxtLink>
          <span v-else>{{ copy[item.status] }}</span>
        </template>
      </WorkspaceItemGroup>
      <div class="production-actions">
        <gcds-button v-if="!review" id="listing-task-review" :lang="locale" @gcdsClick="emit('navigate', 'listing', 'review')">{{ copy.review }}</gcds-button>
        <gcds-button v-if="review && writable && ready" :lang="locale" @gcdsClick="emit('navigate', 'publish')">{{ copy.select }}</gcds-button>
        <gcds-button v-if="review" :lang="locale" button-role="secondary" @gcdsClick="back">{{ copy.back }}</gcds-button>
        <gcds-button :lang="locale" button-role="secondary" @gcdsClick="emit('navigate', 'overview')">{{ copy.exit }}</gcds-button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.listing { display: grid; gap: 1.5rem; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
.listing a { display: inline-flex; min-height: 44px; align-items: center; }
</style>

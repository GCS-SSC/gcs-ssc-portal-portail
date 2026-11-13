<script setup lang="ts">
import { formatMoney } from '../../domain/money'
const portal = usePortal()
const route = useRoute()
const { locale, localize, localePath } = useLocale()
const search = ref('')
const availability = ref('all')
const opportunities = computed(() => {
  const query = search.value.trim().toLocaleLowerCase(locale.value)
  return portal.opportunities.value.filter(opportunity => `${localize(opportunity.title)} ${localize(opportunity.description)}`.toLocaleLowerCase(locale.value).includes(query) && (availability.value === 'all' || (availability.value === 'open' ? !opportunity.closed : opportunity.closed)))
})
const applications = computed(() => portal.bundles.value.filter(bundle => bundle.context.kind === 'application'))
function searchChanged(event: Event) { const target = event.target; if (target && 'value' in target && typeof target.value === 'string') search.value = target.value }
function availabilityChanged(event: Event) { const target = event.target; if (target && 'value' in target && typeof target.value === 'string') availability.value = target.value }
function path(id: string) { return localePath(`/funding/${id}?organization=${portal.organization.value?.id ?? ''}`) }
function sectionPath(hash: string) { return { path: route.path, query: route.query, hash } }
async function focusSection() {
  await nextTick()
  const target = route.hash === '#applications-heading' || route.hash === '#opportunities-heading'
    ? document.getElementById(route.hash.slice(1))
    : route.hash ? null : document.getElementById('main-content')
  target?.focus({ preventScroll: true })
}
function refocusSection(event: MouseEvent, hash: string) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || route.hash !== hash) return
  const link = event.currentTarget
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
  void focusSection()
}
watch(() => route.hash, focusSection)
onMounted(focusSection)
function date(value: string) { return new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value)) }
</script>

<template>
  <div>
    <h1 class="page-heading">{{ locale === 'fr' ? 'Financement' : 'Funding' }}</h1>
    <p class="history-jump"><NuxtLink class="funding-section-link" :to="sectionPath('#applications-heading')" @click.capture="refocusSection($event, '#applications-heading')">{{ locale === 'fr' ? 'Vos demandes' : 'Your applications' }} ({{ applications.length }})</NuxtLink></p>
    <section aria-labelledby="opportunities-heading">
      <h2 id="opportunities-heading" class="funding-section-heading" tabindex="-1">{{ locale === 'fr' ? 'Occasions' : 'Opportunities' }}</h2>
      <form class="search-controls" role="search" :aria-label="locale === 'fr' ? 'Rechercher des occasions' : 'Search opportunities'" @submit.prevent>
        <gcds-input input-id="funding-search" name="funding-search" :label="locale === 'fr' ? 'Rechercher des occasions' : 'Search opportunities'" :value="search" :lang="locale" @gcdsInput="searchChanged" />
        <gcds-select select-id="funding-availability" name="funding-availability" :label="locale === 'fr' ? 'Disponibilité' : 'Availability'" :value="availability" :lang="locale" @gcdsChange="availabilityChanged">
          <option value="all">{{ locale === 'fr' ? 'Toutes les occasions' : 'All opportunities' }}</option>
          <option value="open">{{ locale === 'fr' ? 'Ouvertes' : 'Open' }}</option>
          <option value="closed">{{ locale === 'fr' ? 'Fermées' : 'Closed' }}</option>
        </gcds-select>
      </form>
      <p role="status">{{ opportunities.length }} {{ locale === 'fr' ? (opportunities.length > 1 ? 'occasions' : 'occasion') : (opportunities.length === 1 ? 'opportunity' : 'opportunities') }}</p>
      <ul v-if="opportunities.length" class="record-list">
        <li v-for="opportunity in opportunities" :key="opportunity.id" class="record-row opportunity-row">
          <div class="record-heading"><h3><NuxtLink :to="path(opportunity.id)">{{ localize(opportunity.title) }}</NuxtLink></h3><span class="status">{{ opportunity.closed ? (locale === 'fr' ? 'Fermée' : 'Closed') : (locale === 'fr' ? 'Ouverte' : 'Open') }}</span></div>
          <p>{{ localize(opportunity.description) }}</p>
          <dl class="opportunity-details">
            <div><dt>{{ locale === 'fr' ? 'Financement maximal' : 'Maximum funding' }}</dt><dd>{{ formatMoney(opportunity.amount, locale) }}</dd></div>
            <div><dt>{{ locale === 'fr' ? 'Date limite' : 'Deadline' }}</dt><dd>{{ date(opportunity.deadline) }}</dd></div>
          </dl>
          <p v-if="opportunity.requirements[0]" class="metadata">{{ localize(opportunity.requirements[0]) }}</p>
        </li>
      </ul>
      <div v-else class="empty-state"><p>{{ locale === 'fr' ? 'Aucune occasion ne correspond à ces filtres.' : 'No opportunities match these filters.' }}</p><gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="search = ''; availability = 'all'">{{ locale === 'fr' ? 'Effacer les filtres' : 'Clear filters' }}</gcds-button></div>
    </section>
    <section class="application-history" aria-labelledby="applications-heading">
      <h2 id="applications-heading" class="funding-section-heading" tabindex="-1">{{ locale === 'fr' ? 'Vos demandes' : 'Your applications' }}</h2>
      <DiscoveryBundleList v-if="applications.length" :bundles="applications" />
      <p v-else class="empty-state">{{ locale === 'fr' ? 'Aucune demande accessible pour cette organisation.' : 'No accessible applications for this organization.' }} <NuxtLink class="funding-section-link" :to="sectionPath('#opportunities-heading')" @click.capture="refocusSection($event, '#opportunities-heading')">{{ locale === 'fr' ? 'Trouver du financement' : 'Find funding' }}</NuxtLink></p>
    </section>
  </div>
</template>

<style scoped>
.application-history { margin-block: 2rem 3rem; }
.funding-section-heading { font: var(--gcds-heading-h3-desktop); }
.funding-section-link { display: inline-flex; align-items: center; min-block-size: 2.75rem; padding-block: var(--gcds-spacing-100); }
.history-jump { margin-block: 0 var(--gcds-spacing-300); }
.search-controls { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 2rem; }
.record-list { list-style: none; padding: 0; }
.opportunity-row { padding-block: 1.5rem; border-bottom: 1px solid #d6d9dc; }
.record-heading { display: flex; justify-content: space-between; gap: 1rem; align-items: baseline; }
h3 { margin: 0; font-size: 1.4rem; }
.opportunity-details { display: flex; gap: 1rem 3rem; flex-wrap: wrap; }
dt { color: #52575b; font-size: .9rem; } dd { margin: .25rem 0 0; }
@media (max-width: 40rem) { .search-controls { grid-template-columns: 1fr; gap: .5rem; } .record-heading { flex-direction: column; gap: .5rem; } }
@media (width < 48em) { .funding-section-heading { font: var(--gcds-heading-h3-mobile); } }
</style>

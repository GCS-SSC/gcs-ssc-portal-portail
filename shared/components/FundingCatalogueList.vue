<script setup lang="ts">
import type { LocationQueryRaw } from 'vue-router'
import { displayRecordId } from 'portal-portail-record-ids'
import { catalogueFacts, catalogueGroups, isOpportunityOpen, opportunityFilters } from '../opportunityFilters'
import type { CatalogueEntry, CatalogueFilter } from '../opportunityFilters'

const props = defineProps<{
  items: CatalogueEntry[]
  kind: 'agreement' | 'opportunity'
  locale: 'en' | 'fr'
  empty?: string
  pageSize?: number
}>()
const locale = toRef(props, 'locale')
const t = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const route = useRoute()
const router = useRouter()
const isAgreement = computed(() => props.kind === 'agreement')
const openOnly = computed(() => !isAgreement.value && route.query.availability === 'open')
const folders = computed(() => [
  { label: t('All opportunities', 'Toutes les occasions'), current: !openOnly.value, to: { query: { ...route.query, availability: undefined } } },
  { label: t('Open now', 'Ouvertes maintenant'), current: openOnly.value, to: { query: { ...route.query, availability: 'open' } } },
])
const now = ref(Date.now())
watchEffect(onCleanup => {
  if (!import.meta.client || isAgreement.value) return
  let next = Infinity
  for (const { context } of props.items) {
    for (const time of [Date.parse(context.opensAt ?? ''), Date.parse(context.closesAt ?? '')]) {
      if (time > now.value && time < next) next = time
    }
  }
  if (!Number.isFinite(next)) return
  const timer = setTimeout(() => { now.value = Date.now() }, Math.min(next - Date.now(), 2147483647))
  onCleanup(() => clearTimeout(timer))
})
const query = computed(() => typeof route.query.q === 'string' ? route.query.q : '')
const keyword = ref(query.value)
watch(query, value => { if (value !== keyword.value) keyword.value = value })
const sort = computed(() => route.query.sort === 'closing' || route.query.sort === 'name' ? route.query.sort : isAgreement.value ? 'name' : 'opening')
const date = (value: string) => new Date(value).toLocaleDateString(locale.value, { dateStyle: 'long', timeZone: 'UTC' })
const facets = computed<CatalogueFilter<CatalogueEntry>[]>(() => isAgreement.value ? [
  {
    key: 'program', label: t('Program', 'Programme'),
    values: item => item.context.program
      ? [{ value: displayRecordId('agency', item.agencyId) + '.' + displayRecordId('program', item.context.program.id), label: item.context.program.title[locale.value] }] : [],
  },
  {
    key: 'stream', label: t('Stream', 'Volet'),
    values: item => item.context.streamId && item.context.streamTitle
      ? [{ value: displayRecordId('agency', item.agencyId) + '.' + displayRecordId('stream', item.context.streamId), label: item.context.streamTitle[locale.value] }] : [],
  },
] : [
  {
    key: 'stream', label: t('Stream', 'Volet'),
    values: item => (item.context.streams ?? []).map(stream => ({
      value: displayRecordId('agency', item.agencyId) + '.' + displayRecordId('stream', stream.id),
      label: stream.title[locale.value],
    })),
  },
  ...opportunityFilters<CatalogueEntry>(locale.value, item => item.context.information),
])
function selected(key: string) {
  const value = route.query[key]
  return Array.isArray(value) ? value.filter(item => typeof item === 'string') : typeof value === 'string' ? [value] : []
}
const groups = computed(() => catalogueGroups(facets.value, props.items, selected))
function facts(item: CatalogueEntry): [string, string][] {
  const metadata: [string, string][] = []
  if (item.reference) metadata.push(['ID', item.reference])
  if (isAgreement.value) {
    metadata.push([t('Agreement reference', 'Référence de l’entente'), item.context.agreementNumber ?? displayRecordId('agreement', item.id)])
  }
  metadata.push(...catalogueFacts(facets.value, item, locale.value, item.context.information?.maximumCents))
  if (item.context.opensAt && item.context.closesAt) {
    metadata.push([t('Opens', 'Ouverture'), date(item.context.opensAt)], [t('Closes', 'Clôture'), date(item.context.closesAt)])
  }
  return metadata
}
const matches = computed(() => {
  const match = keyword.value.trim().toLocaleLowerCase(locale.value)
  return props.items.filter(item => {
    const context = item.context
    if (openOnly.value && !isOpportunityOpen(context, now.value)) return false
    const labels = [context.title.en, context.title.fr, context.program?.title.en, context.program?.title.fr,
      context.streamTitle?.en, context.streamTitle?.fr, ...context.streams?.flatMap(item => [item.title.en, item.title.fr]) ?? [],
       context.information?.summary?.en, context.information?.summary?.fr, ...facts(item).map(([, value]) => value)]
    return labels.some(value => value?.toLocaleLowerCase(locale.value).includes(match))
      && groups.value.every(({ selected: choices, values }) => {
        return !choices.length || values(item).some(value => choices.includes(value.value))
      })
  }).sort((left, right) => {
    if (sort.value !== 'name') {
      const key = sort.value === 'closing' ? 'closesAt' : 'opensAt'
      const a = left.context[key]
      const b = right.context[key]
      if (a && b) return key === 'opensAt' ? Date.parse(b) - Date.parse(a) : Date.parse(a) - Date.parse(b)
      if (a || b) return a ? -1 : 1
    }
    return left.context.title[locale.value].localeCompare(right.context.title[locale.value], locale.value)
  })
})
let pendingQuery: LocationQueryRaw | undefined
async function updateQuery(changes: LocationQueryRaw) {
  const next = { ...pendingQuery ?? router.currentRoute.value.query, ...changes }
  pendingQuery = next
  try {
    await router.replace({ query: next })
  } finally {
    if (pendingQuery === next) pendingQuery = undefined
  }
}
function change(key: string, value: string | string[] | undefined) {
  void updateQuery({ q: keyword.value || undefined, [key]: value })
}
function search(value: string) {
  keyword.value = value
  change('q', value || undefined)
}
function setSort(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') change('sort', event.detail)
}
function clear() {
  keyword.value = ''
  void updateQuery({ q: undefined, sort: undefined, availability: undefined, ...Object.fromEntries(facets.value.map(({ key }) => [key, undefined])) })
}
const page = ref(1)
const pageCount = computed(() => props.pageSize ? Math.max(1, Math.ceil(matches.value.length / props.pageSize)) : 1)
const visibleItems = computed(() => props.pageSize
  ? matches.value.slice((page.value - 1) * props.pageSize, page.value * props.pageSize)
  : matches.value)
watch(() => route.fullPath, () => { page.value = 1 })
watch(pageCount, count => { page.value = Math.min(page.value, count) })
function reveal(id: string) {
  const index = matches.value.findIndex(item => item.id === id)
  if (index < 0) clear()
  else if (props.pageSize) page.value = Math.floor(index / props.pageSize) + 1
}
defineExpose({ reveal })
</script>

<template>
  <CatalogueBrowse :class="{ 'opportunity-list': !isAgreement }" :locale="locale" :model-value="keyword" search-id="catalogue-search"
    :search-label="isAgreement ? t('Search agreements', 'Rechercher des ententes') : t('Search opportunities', 'Rechercher des occasions')"
    :collapsed="isAgreement" :result-count="matches.length"
    :count-label="isAgreement ? t('Agreements found', 'Ententes trouvées') : t('Opportunities found', 'Occasions trouvées')"
    :filter-label="isAgreement ? t('Filter agreements', 'Filtrer les ententes') : t('Filter opportunities', 'Filtrer les occasions')"
    :groups="groups" @update:model-value="search" @clear="clear" @change="change">
    <template v-if="!isAgreement" #filters>
      <WorkspaceSectionNav class="opportunity-folders" :label="t('Opportunity folders', 'Dossiers des occasions')" :items="folders" />
    </template>
    <template #sort>
      <div class="catalogue-controls">
        <gcds-select select-id="catalogue-sort" name="catalogue-sort" :label="t('Sort by', 'Trier par')" :lang="locale"
          :value="sort" @gcdsChange="setSort">
          <option value="name">{{ isAgreement ? t('Agreement name', 'Nom de l’entente') : t('Opportunity name', 'Nom de l’occasion') }}</option>
          <option v-if="!isAgreement" value="opening">{{ t('Opening date', 'Date d’ouverture') }}</option>
          <option value="closing">{{ t('Closing date', 'Date de clôture') }}</option>
        </gcds-select>
        <slot name="actions" />
      </div>
    </template>
    <p v-if="!items.length">
      {{ empty ?? (isAgreement
        ? t('No agreements are available to you for this organization.', 'Aucune entente ne vous est accessible pour cette organisation.')
        : t('No funding opportunities are available to you for this organization.', 'Aucune occasion de financement ne vous est accessible pour cette organisation.')) }}
    </p>
    <p v-else-if="openOnly && !matches.length">
      {{ t('No open opportunities match your filters. Try All opportunities or clear the filters.', 'Aucune occasion ouverte ne correspond à vos filtres. Sélectionnez Toutes les occasions ou effacez les filtres.') }}
    </p>
    <p v-else-if="!matches.length">
      {{ isAgreement
        ? t('No agreements match your search. Try a different keyword or clear the filters.', 'Aucune entente ne correspond à votre recherche. Essayez un autre mot-clé ou effacez les filtres.')
        : t('No opportunities match your search. Try a different keyword or clear the filters.', 'Aucune occasion ne correspond à votre recherche. Essayez un autre mot-clé ou effacez les filtres.') }}
    </p>
    <CatalogueResult v-for="item in visibleItems" :key="item.agencyId + '/' + item.id" :title="item.context.title[locale]"
      :description="item.context.information?.summary?.[locale]" :facts="facts(item)" :to="item.to"
      :status="!isAgreement && item.context.closesAt && Date.parse(item.context.closesAt) <= now ? t('Closed', 'Fermé') : undefined">
      <slot name="record-actions" :id="item.id" />
    </CatalogueResult>
    <nav v-if="pageCount > 1" class="catalogue-controls" :aria-label="t('Funding results pages', 'Pages de résultats de financement')">
      <gcds-button v-if="page > 1" type="button" button-role="secondary" size="small" :lang="locale" @gcdsClick="page--">{{ t('Previous', 'Précédent') }}</gcds-button>
      <span>Page {{ page }}</span>
      <gcds-button v-if="page < pageCount" type="button" button-role="secondary" size="small" :lang="locale" @gcdsClick="page++">{{ t('Next', 'Suivant') }}</gcds-button>
    </nav>
  </CatalogueBrowse>
</template>

<style scoped>
.catalogue-controls { display: flex; gap: 1rem; align-items: end; justify-content: space-between; flex-wrap: wrap; }
.catalogue-controls gcds-select { display: block; max-width: min(100%, 17rem); }
.opportunity-list :deep(h2), .opportunity-list :deep(h3) { font: revert; }
.opportunity-list :deep(p) { line-height: inherit; }
.opportunity-folders { margin-block-start: var(--gcds-spacing-300); }
</style>

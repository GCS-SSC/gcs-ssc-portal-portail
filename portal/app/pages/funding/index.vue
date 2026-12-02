<script setup lang="ts">
definePageMeta({
  designPreview: { options: opportunityListPreview, resetQuery: ['q', 'applicants', 'regions', 'funders', 'amounts', 'sort'] },
  middleware: to => {
    if (to.query.view !== 'applications') return
    const { view, ...query } = to.query
    return navigateTo({ path: '/funding/applications', query }, { replace: true })
  }
})

import { opportunityListPreview } from '~/preview/funding'
import { designedOpportunities } from '~/fixtures/designed-forms'
import { amountBands, applicantTypes, funders, opportunities, regions } from '~/fixtures/funding'

const { locale, t, portalPath, facts, browseQuery } = useFundingDisplay()
const route = useRoute()
const { selected: preview, select: selectPreview } = usePortalPreview()
const title = computed(() => t('Funding opportunities', 'Occasions de financement'))
useHead(() => ({ title: title.value }))

const read = (key: string) => {
  const value = route.query[key]
  return typeof value === 'string' ? value : ''
}
const keyword = ref('')
watch([() => read('q'), () => preview.value?.id], ([value, state]) => {
  keyword.value = value || (state === 'no-results' ? 'zz-example' : '')
}, { immediate: true })
const types = computed(() => read('applicants').split(',').filter(Boolean))
const locations = computed(() => read('regions').split(',').filter(Boolean))
const selectedFunders = computed(() => read('funders').split(',').filter(Boolean))
const selectedAmounts = computed(() => read('amounts').split(',').filter(Boolean))
const sort = computed(() => read('sort') || 'opening')

function options(labels: Record<string, { en: string; fr: string }>) {
  return Object.entries(labels).map(([value, label]) => ({ value, label: label[locale.value] }))
}
const groups = computed(() => [
  { key: 'applicants', label: t('Who can apply', 'Qui peut présenter une demande'), options: options(applicantTypes), selected: types.value },
  { key: 'regions', label: t('Location', 'Lieu'), options: options(regions), selected: locations.value },
  { key: 'funders', label: t('Funding organization', 'Organisme de financement'), options: options(funders), selected: selectedFunders.value },
  { key: 'amounts', label: t('Maximum funding amount', 'Montant maximal du financement'), options: amountBands.map(band => ({ value: band.id, label: band.label[locale.value] })), selected: selectedAmounts.value }
])

function update(key: string, value: string) {
  const query: Record<string, string> = { ...browseQuery.value }
  if (keyword.value) query.q = keyword.value
  else delete query.q
  if (value) query[key] = value
  else delete query[key]
  return navigateTo(portalPath('/funding', query), { replace: true })
}
function updateSearch(event: Event) {
  const target = event.target
  if (!target || !('value' in target) || typeof target.value !== 'string') return
  keyword.value = target.value
  void update('q', keyword.value)
}
async function clear() {
  if (preview.value) await selectPreview('catalogue')
  keyword.value = ''
  return navigateTo(portalPath('/funding'), { replace: true })
}
function change(key: string, event: Event) {
  const target = event.target
  if (target && 'value' in target && typeof target.value === 'string') void update(key, target.value)
}
const matches = computed(() => {
  const query = keyword.value.trim().toLocaleLowerCase(locale.value)
  return [...opportunities, ...designedOpportunities].filter(item =>
    [item.title[locale.value], item.description[locale.value], ...facts(item).map(([, value]) => value)].some(value => value.toLocaleLowerCase(locale.value).includes(query))
    && (!types.value.length || item.applicants.some(type => types.value.includes(type)))
    && (!locations.value.length || item.regions.some(region => locations.value.includes(region)))
    && (!selectedFunders.value.length || selectedFunders.value.includes(item.funder))
    && (!selectedAmounts.value.length || selectedAmounts.value.includes(amountBands.find(band => item.maximum <= band.ceiling)?.id ?? ''))
  ).sort((left, right) => {
    if (sort.value === 'closing') return left.closes.localeCompare(right.closes)
    if (sort.value === 'name') return left.title[locale.value].localeCompare(right.title[locale.value], locale.value)
    return right.opens.localeCompare(left.opens)
  })
})
</script>

<template>
  <DemoPageHeading :title="title" />
  <div class="funding-catalogue">
    <gcds-input class="funding-search" input-id="funding-keyword" name="funding-keyword" :label="t('Search opportunities', 'Rechercher des occasions')" :lang="locale" :value="keyword" validate-on="other" @gcdsInput="updateSearch" />
    <CatalogueSearchSidebar
      :result-count="matches.length"
      :count-label="t('Opportunities found', 'Occasions trouvées')"
      :label="t('Filter opportunities', 'Filtrer les occasions')"
      :groups="groups"
      @clear="clear"
      @change="(key, selected) => update(key, selected.join(','))"
    />
    <div class="funding-results">
      <gcds-select select-id="funding-sort" name="funding-sort" :label="t('Sort by', 'Trier par')" :lang="locale" :value="sort" @gcdsChange="change('sort', $event)">
        <option value="opening">{{ t('Opening date', 'Date d’ouverture') }}</option>
        <option value="closing">{{ t('Closing date', 'Date de clôture') }}</option>
        <option value="name">{{ t('Opportunity name', 'Nom de l’occasion') }}</option>
      </gcds-select>
      <p v-if="!matches.length">{{ t('No opportunities match your search. Try a different keyword or clear the filters.', 'Aucune occasion ne correspond à votre recherche. Essayez un autre mot-clé ou effacez les filtres.') }}</p>
      <CatalogueResult
        v-for="item in matches"
        :key="item.id"
        :title="item.title[locale]"
        :description="item.description[locale]"
        :facts="facts(item)"
        :status="item.closed ? t('Closed', 'Fermé') : undefined"
        :to="portalPath(`/funding/${item.id}`, browseQuery)"
      />
    </div>
  </div>
</template>

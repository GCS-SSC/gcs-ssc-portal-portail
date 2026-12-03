<script setup lang="ts">
const props = defineProps<{ organizationId: string }>()
const { locale, t, portalPath } = usePortalLocale()
const { items, status, load, submittedLabel } = useApplicantActivity(props.organizationId, 'application')
const keyword = ref('')
const states = ref<string[]>([])
const sort = ref('recent')
const groups = computed(() => [{
  key: 'status', label: t('Status', 'État'), selected: states.value,
  options: [...new Map(items.value.map(item => [item.state, item.statusText]))].map(([value, label]) => ({ value, label })),
}])
const results = computed(() => {
  const match = keyword.value.trim().toLocaleLowerCase(locale.value)
  const found = items.value.filter(item =>
    (!states.value.length || states.value.includes(item.state))
    && [item.reference, item.titleText, item.contextText, item.statusText]
      .some(value => value.toLocaleLowerCase(locale.value).includes(match)))
  return sort.value === 'name' ? found.sort((a, b) => a.titleText.localeCompare(b.titleText, locale.value)) : found
})
function changeSort(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') sort.value = event.detail
}
function facts(item: typeof items.value[number]): [string, string][] {
  const detail: [string, string][] = [[t('Funding opportunity', 'Occasion de financement'), item.contextText]]
  if (item.date) detail.push([submittedLabel.value, item.date])
  return detail
}
function clear() {
  keyword.value = ''
  states.value = []
  sort.value = 'recent'
}
</script>

<template>
  <DemoPageHeading :title="t('Your applications', 'Vos demandes')" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <CatalogueBrowse :locale="locale" v-else-if="items.length" v-model="keyword" search-id="application-search"
    :search-label="t('Search applications', 'Rechercher des demandes')" :result-count="results.length"
    :count-label="t('Applications found', 'Demandes trouvées')" :filter-label="t('Filter applications', 'Filtrer les demandes')"
    :groups="groups" @clear="clear" @change="(_, selected) => states = selected">
    <template #sort>
      <gcds-select select-id="application-sort" name="application-sort" :label="t('Sort by', 'Trier par')" :lang="locale"
        :value="sort" @gcdsChange="changeSort">
        <option value="recent">{{ t('Drafts and recent submissions', 'Brouillons et demandes récentes') }}</option>
        <option value="name">{{ t('Application name', 'Nom de la demande') }}</option>
      </gcds-select>
    </template>
    <p v-if="!results.length">{{ t('No applications match your search.', 'Aucune demande ne correspond à votre recherche.') }}</p>
    <CatalogueResult v-for="item in results" :key="item.state + ':' + item.id"
      :title="`${item.reference} · ${item.titleText}`" :status="item.statusText" :to="item.to"
      :facts="facts(item)" />
  </CatalogueBrowse>
  <template v-else>
    <p>{{ t('There are no applications for this organization.', 'Il n’y a aucune demande pour cette organisation.') }}</p>
    <NuxtLink :to="portalPath('/funding', { organization: organizationId })">{{ t('Funding opportunities', 'Occasions de financement') }}</NuxtLink>
  </template>
</template>

<script setup lang="ts">
import { fundingOpportunities } from '~/fixtures/funding'
import { applicationListPreview } from '~/preview/funding'
import { submissionTitle } from '~/survey'

definePageMeta({ designPreview: { options: applicationListPreview } })

const { selected: preview, select: selectPreview } = usePortalPreview()
const denied = computed(() => preview.value?.id === 'access-required')
const { locale, t, portalPath, date } = useFundingDisplay()
const { applications, loaded, storageProblem } = useFundingApplications()
const title = computed(() => t('Your applications', 'Vos demandes'))
useHead(() => ({ title: title.value }))

const keyword = ref('')
const selectedStatuses = ref<string[]>([])
const sort = ref('recent')
watch(() => preview.value?.id, state => {
  keyword.value = state === 'no-results' ? 'zz-example' : ''
  selectedStatuses.value = []
  sort.value = 'recent'
}, { immediate: true })
const statuses = computed(() => [
  { value: 'draft', label: t('Draft', 'Brouillon') },
  { value: 'submitted', label: t('Submitted (simulated)', 'Soumise (simulation)') }
])
const groups = computed(() => [{
  key: 'status',
  label: t('Status', 'État'),
  options: statuses.value,
  selected: selectedStatuses.value
}])

function applicationId(personId: string, opportunityId: string) {
  // Derive the mock reference from the existing record key so saved drafts keep it.
  let hash = 2166136261
  for (const character of JSON.stringify([personId, opportunityId])) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  }
  const suffix = ((hash >>> 0) % (36 ** 6)).toString(36).padStart(6, '0').toUpperCase()
  return `1-${suffix}`
}

const historyRows = computed(() => (preview.value?.id === 'empty' || denied.value ? [] : applications.value).flatMap(application => {
  const opportunity = fundingOpportunities.find(item => item.id === application.opportunityId)
  if (!opportunity) return []
  const id = applicationId(application.personId, opportunity.id)
  const name = submissionTitle(application.definition, application.answers)
    ?? (application.answers.projectName?.trim() || t('Untitled application', 'Demande sans titre'))
  const status = application.submittedAt ? 'submitted' : 'draft'
  const facts: [string, string][] = [
    [t('Funding opportunity', 'Occasion de financement'), opportunity.title[locale.value]],
    [t('Status', 'État'), statuses.value.find(option => option.value === status)?.label ?? status]
  ]
  if (application.submittedAt) facts.push([t('Date submitted', 'Date de soumission'), date(application.submittedAt)])
  return [{ id, name, status, facts, opportunity, submittedAt: application.submittedAt }]
}))

const results = computed(() => {
  const query = keyword.value.trim().toLocaleLowerCase(locale.value)
  return historyRows.value.filter(item =>
    [item.id, item.name, item.opportunity.title[locale.value]].some(value => value.toLocaleLowerCase(locale.value).includes(query))
    && (!selectedStatuses.value.length || selectedStatuses.value.includes(item.status))
  ).sort((left, right) => {
    const byName = left.name.localeCompare(right.name, locale.value)
    return sort.value === 'name' ? byName : (right.submittedAt ?? '').localeCompare(left.submittedAt ?? '') || byName
  })
})

function updateSearch(event: Event) {
  const target = event.target
  if (target && 'value' in target && typeof target.value === 'string') keyword.value = target.value
}
function updateSort(event: Event) {
  const target = event.target
  if (target && 'value' in target && typeof target.value === 'string') sort.value = target.value
}
async function clear() {
  if (preview.value?.id === 'no-results') await selectPreview('history')
  keyword.value = ''
  selectedStatuses.value = []
  sort.value = 'recent'
}
</script>

<template>
  <PortalPageHeading :title="title" />
  <FundingStorageNotice :problem="preview?.id === 'storage-recovered' ? 'recovered' : preview?.id === 'storage-unavailable' ? 'unavailable' : storageProblem" />
  <gcds-notice v-if="denied" notice-role="info" notice-title-tag="h2" :lang="locale" :notice-title="t('You do not have access to these applications', 'Vous n’avez pas accès à ces demandes')">
    <p>{{ t('Ask your organization administrator for application access.', 'Demandez à l’administrateur de votre organisation de vous donner accès aux demandes.') }}</p>
    <NuxtLink :to="portalPath('/funding')">{{ t('Browse funding opportunities', 'Parcourir les occasions de financement') }}</NuxtLink>
  </gcds-notice>
  <div v-else-if="loaded" class="funding-catalogue">
    <gcds-input class="funding-search" input-id="application-search" name="application-search" :label="t('Search applications', 'Rechercher des demandes')" :lang="locale" :value="keyword" validate-on="other" @gcdsInput="updateSearch" />
    <CatalogueSearchSidebar
      :result-count="results.length"
      :count-label="t('Applications found', 'Demandes trouvées')"
      :label="t('Filter applications', 'Filtrer les demandes')"
      :groups="groups"
      @clear="clear"
      @change="(_key, values) => selectedStatuses = values"
    />
    <div class="funding-results">
      <gcds-select select-id="application-sort" name="application-sort" :label="t('Sort by', 'Trier par')" :lang="locale" :value="sort" @gcdsChange="updateSort">
        <option value="recent">{{ t('Latest submissions', 'Soumissions récentes') }}</option>
        <option value="name">{{ t('Application title', 'Titre de la demande') }}</option>
      </gcds-select>
      <template v-if="!historyRows.length">
        <p>{{ t('You have no applications yet.', 'Vous n’avez aucune demande pour le moment.') }}</p>
        <NuxtLink :to="portalPath('/funding')">{{ t('Browse funding opportunities', 'Parcourir les occasions de financement') }}</NuxtLink>
      </template>
      <p v-else-if="!results.length">{{ t('No applications match your search. Try a different keyword or clear the filters.', 'Aucune demande ne correspond à votre recherche. Essayez un autre mot-clé ou effacez les filtres.') }}</p>
      <CatalogueResult
        v-for="item in results"
        :key="item.id"
        :title="`${item.id} · ${item.name}`"
        :facts="item.facts"
        :to="portalPath(`/funding/${item.opportunity.id}/apply`)"
      />
    </div>
  </div>
</template>

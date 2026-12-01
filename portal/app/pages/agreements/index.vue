<script setup lang="ts">
import { agreements } from '~/fixtures/agreements'
import { agreementPreview } from '~/preview/agreements'

definePageMeta({ designPreview: { options: agreementPreview, resetQuery: ['agreement'] } })

const route = useRoute()
const { selected: preview, select: selectPreview } = usePortalPreview()

const { locale, portalPath } = usePortalLocale()
const t = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const title = computed(() => t('Agreements', 'Ententes'))
useHead(() => ({ title: title.value }))

const keyword = ref('')
watch(() => preview.value?.id, id => {
  keyword.value = id === 'no-results' ? 'north' : ''
}, { immediate: true })

const router = useRouter()
watch(() => route.query.agreement, id => {
  if (id === undefined) return
  const query = { ...route.query }
  delete query.agreement
  const record = agreements.find(agreement => agreement.id === id)
  void router.replace({ path: record ? `/agreements/${record.id}` : route.path, query })
}, { immediate: true })
const blocked = computed(() => {
  switch (preview.value?.id) {
    case 'none-assigned':
      return { heading: title.value, title: t('No agreements are available', 'Aucune entente n’est disponible'), hint: t('There are no agreements assigned to this organization.', 'Aucune entente n’est assignée à cette organisation.'), next: t('Check your organization', 'Vérifiez votre organisation'), guidance: t('You are working with Northern Learning Association. If your agreement belongs to another organization, choose that organization to continue.', 'Vous travaillez avec l’Association d’apprentissage du Nord. Si votre entente appartient à une autre organisation, choisissez cette organisation pour continuer.') }
    case 'subject-access-required':
      return { heading: title.value, title: t('You do not have agreement access', 'Vous n’avez pas accès aux ententes'), hint: t('Your organization membership does not give you access to agreement records. An agreement subject grant is required.', 'Votre appartenance à l’organisation ne vous donne pas accès aux dossiers d’entente. Une autorisation liée à un sujet est requise.'), next: t('Review people and permissions', 'Vérifiez les personnes et les autorisations'), guidance: t('As an organization administrator, you can manage people and their permissions. That role does not give you business access.', 'En tant qu’administrateur de l’organisation, vous pouvez gérer les personnes et leurs autorisations. Ce rôle ne vous donne pas accès aux dossiers.') }
  }

})

const filters = [
  { key: 'program', label: { en: 'Program', fr: 'Programme' } },
  { key: 'stream', label: { en: 'Stream', fr: 'Volet' } },
  { key: 'funder', label: { en: 'Funding organization', fr: 'Organisme de financement' } }
] as const
const selected = ref<Record<string, string[]>>({})
const sort = ref('name')
const groups = computed(() => filters.map(({ key, label }) => ({
  key,
  label: label[locale.value],
  options: [...new Map(agreements.map(item => [item[key].en, item[key][locale.value]])).entries()]
    .map(([value, label]) => ({ value, label })),
  selected: selected.value[key] ?? []
})))
const currency = computed(() => new Intl.NumberFormat(t('en-CA', 'fr-CA'), { style: 'currency', currency: 'CAD' }))
const results = computed(() => {
  const query = keyword.value.trim().toLocaleLowerCase(locale.value)
  return agreements.filter(item =>
    [item.title[locale.value], item.reference, item.description[locale.value], ...filters.map(({ key }) => item[key][locale.value])].some(value => value.toLocaleLowerCase(locale.value).includes(query))
    && filters.every(({ key }) => !selected.value[key]?.length || selected.value[key]?.includes(item[key].en))
  ).sort((a, b) => sort.value === 'value' ? b.value - a.value : a.title[locale.value].localeCompare(b.title[locale.value], locale.value))
})

function facts(item: (typeof agreements)[number]): [string, string][] {
  return [
    [t('Agreement reference', 'Référence de l’entente'), item.reference],
    ...filters.map(({ key, label }): [string, string] => [label[locale.value], item[key][locale.value]]),
    [t('Agreement value', 'Valeur de l’entente'), currency.value.format(item.value)]
  ]
}

function updateSearch(event: Event) {
  const target = event.target
  if (target && 'value' in target && typeof target.value === 'string') keyword.value = target.value
}
function updateSort(event: Event) {
  const target = event.target
  if (target && 'value' in target && typeof target.value === 'string') sort.value = target.value
}
async function clear() {
  if (preview.value?.id === 'no-results') await selectPreview('list')
  keyword.value = ''
  selected.value = {}
  sort.value = 'name'
}
</script>

<template>
  <template v-if="blocked">
    <PortalPageHeading :title="blocked.heading" />
    <gcds-notice :lang="locale" notice-role="info" notice-title-tag="h2" :notice-title="blocked.title">
      <gcds-text margin-bottom="0">{{ blocked.hint }}</gcds-text>
    </gcds-notice>
    <section class="agreement-access-guidance">
      <gcds-heading tag="h2">{{ blocked.next }}</gcds-heading>
      <gcds-text>{{ blocked.guidance }}</gcds-text>
      <NuxtLink :to="portalPath('/home')">{{ t('Home', 'Accueil') }}</NuxtLink>
    </section>
  </template>

  <template v-else>
    <PortalPageHeading :title="title" :description="t('Search your agreements and find their program and funding details.', 'Recherchez vos ententes et consultez leur programme et leur financement.')" />
    <div class="funding-catalogue">
      <gcds-input class="funding-search" input-id="agreements-search" name="agreements-search" :label="t('Search agreements', 'Rechercher des ententes')" :lang="locale" :value="keyword" validate-on="other" @gcdsInput="updateSearch" />
      <CatalogueSearchSidebar
        collapsed
        :result-count="results.length"
        :count-label="t('Agreements found', 'Ententes trouvées')"
        :label="t('Filter agreements', 'Filtrer les ententes')"
        :groups="groups"
        @clear="clear"
        @change="(key, values) => selected[key] = values"
      />
      <div class="funding-results">
        <gcds-select select-id="agreements-sort" name="agreements-sort" :label="t('Sort by', 'Trier par')" :lang="locale" :value="sort" @gcdsChange="updateSort">
          <option value="name">{{ t('Agreement name', 'Nom de l’entente') }}</option>
          <option value="value">{{ t('Highest agreement value', 'Valeur de l’entente la plus élevée') }}</option>
        </gcds-select>
        <p v-if="!results.length">{{ t('No agreements match your search. Try a different keyword or clear the filters.', 'Aucune entente ne correspond à votre recherche. Essayez un autre mot-clé ou effacez les filtres.') }}</p>
        <CatalogueResult
          v-for="item in results"
          :key="item.id"
          :title="item.title[locale]"
          :description="item.description[locale]"
          :facts="facts(item)"
          :to="portalPath(`/agreements/${item.id}`)"
        />
      </div>
    </div>
  </template>
</template>

<style scoped>
.agreement-access-guidance { margin-top: var(--gcds-spacing-500); }
</style>

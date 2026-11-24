<script setup lang="ts">
import { agreements } from '~/fixtures/agreements'
import { agreementPreview } from '~/preview/agreements'

definePageMeta({ designPreview: { options: agreementPreview, resetQuery: ['agreement'] } })



const route = useRoute()
const { selected: preview, select: selectPreview } = usePortalPreview()
const { locale, portalPath } = usePortalLocale()
const copy = computed(() => locale.value === 'fr' ? {
  title: 'Ententes',
  intro: 'Comparez vos ententes et ouvrez-en une pour consulter son aperçu.',
  search: 'Rechercher des ententes',
  searchHint: 'Recherchez par titre ou référence de l’entente.',
  singular: 'entente',
  plural: 'ententes',
  identity: 'Entente et référence',
  description: 'Description',
  value: 'Valeur (CAD)',
  paid: 'Payé (CAD)',
  unpaid: 'Non payé (CAD)',
  subjects: 'Exécution du projet · Planification et perspectives',
  results: 'Résultats de recherche',
  none: 'Aucune entente ne correspond à votre recherche',
  noneHint: 'Essayez un autre titre ou une autre référence, ou effacez votre recherche pour afficher toutes les ententes accessibles.',
  clear: 'Effacer la recherche',
  scope: 'Seules les ententes pour lesquelles vous avez accès à un sujet sont affichées.',
  noneAssigned: 'Aucune entente n’est disponible',
  noneAssignedHint: 'Aucune entente n’est assignée à cette organisation.',
  access: 'Vous n’avez pas accès aux ententes',
  accessHint: 'Votre appartenance à l’organisation ne vous donne pas accès aux dossiers d’entente. Une autorisation liée à un sujet est requise.',
  checkOrganization: 'Vérifiez votre organisation',
  checkOrganizationHint: 'Vous travaillez avec l’Association d’apprentissage du Nord. Si votre entente appartient à une autre organisation, choisissez cette organisation pour continuer.',
  reviewPeople: 'Vérifiez les personnes et les autorisations',
  reviewPeopleHint: 'En tant qu’administrateur de l’organisation, vous pouvez gérer les personnes et leurs autorisations. Ce rôle ne vous donne pas accès aux dossiers.',
  home: 'Accueil',
} : {
  title: 'Agreements',
  intro: 'Compare your agreements and open one to view its overview.',
  search: 'Search agreements',
  searchHint: 'Search by title or agreement reference.',
  singular: 'agreement',
  plural: 'agreements',
  identity: 'Agreement and reference',
  description: 'Description',
  value: 'Value (CAD)',
  paid: 'Paid (CAD)',
  unpaid: 'Unpaid (CAD)',
  subjects: 'Project delivery · Planning and outlook',
  results: 'Search results',
  none: 'No agreements match your search',
  noneHint: 'Try another title or reference, or clear your search to see all accessible agreements.',
  clear: 'Clear search',
  scope: 'Only agreements for which you have subject access are listed.',
  noneAssigned: 'No agreements are available',
  noneAssignedHint: 'There are no agreements assigned to this organization.',
  access: 'You do not have agreement access',
  accessHint: 'Your organization membership does not give you access to agreement records. An agreement subject grant is required.',
  checkOrganization: 'Check your organization',
  checkOrganizationHint: 'You are working with Northern Learning Association. If your agreement belongs to another organization, choose that organization to continue.',
  reviewPeople: 'Review people and permissions',
  reviewPeopleHint: 'As an organization administrator, you can manage people and their permissions. That role does not give you business access.',
  home: 'Home',
})

const search = ref('')
watch(() => preview.value?.id, id => {
  search.value = id === 'no-results' ? 'north' : ''
}, { immediate: true })
const resultHeading = useTemplateRef('resultHeading')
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
      return { heading: copy.value.title, title: copy.value.noneAssigned, hint: copy.value.noneAssignedHint, next: copy.value.checkOrganization, guidance: copy.value.checkOrganizationHint }
    case 'subject-access-required':
      return { heading: copy.value.title, title: copy.value.access, hint: copy.value.accessHint, next: copy.value.reviewPeople, guidance: copy.value.reviewPeopleHint }
  }

})
const currency = computed(() => new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', {
  style: 'currency',
  currency: 'CAD'
}))
const results = computed(() => {
  const query = search.value.trim().toLocaleLowerCase(locale.value)
  return agreements.filter(agreement =>
    agreement.title[locale.value].toLocaleLowerCase(locale.value).includes(query) ||
    agreement.reference.toLocaleLowerCase(locale.value).includes(query)
  )
})
const count = computed(() => `${results.value.length} ${results.value.length === 1 ? copy.value.singular : copy.value.plural}`)
const columns = computed(() => [
  { field: 'identity', header: copy.value.identity, rowHeader: true, slotted: true },
  { field: 'description', header: copy.value.description },
  { field: 'value', header: copy.value.value, alignment: 'end' },
  { field: 'paid', header: copy.value.paid, alignment: 'end' },
  { field: 'unpaid', header: copy.value.unpaid, alignment: 'end' }
])
const rows = computed(() => results.value.map(agreement => ({
  identity: agreement.title[locale.value],
  description: agreement.description[locale.value],
  value: currency.value.format(agreement.value),
  paid: currency.value.format(agreement.paid),
  unpaid: currency.value.format(agreement.value - agreement.paid)
})))

useHead(() => ({ title: copy.value.title }))

async function clearSearch() {
  if (preview.value?.id === 'no-results') await selectPreview('list')
  search.value = ''
  await nextTick()
  resultHeading.value?.focus()
}

function updateSearch(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') search.value = event.detail
}
</script>

<template>
  <template v-if="blocked">
    <PortalPageHeading :title="blocked.heading" />
    <gcds-notice :lang="locale" notice-role="info" notice-title-tag="h2" :notice-title="blocked.title">
      <gcds-text margin-bottom="0">{{ blocked.hint }}</gcds-text>
    </gcds-notice>
    <section class="agreement-results">
      <gcds-heading tag="h2">{{ blocked.next }}</gcds-heading>
      <gcds-text>{{ blocked.guidance }}</gcds-text>
      <NuxtLink :to="portalPath('/home')">{{ copy.home }}</NuxtLink>
    </section>
  </template>

  <template v-else>
    <PortalPageHeading :title="copy.title" :description="copy.intro" />
    <gcds-input
      class="agreement-search"
      input-id="agreement-search"
      name="agreement-search"
      validate-on="other"
      :label="copy.search"
      :hint="copy.searchHint"
      :lang="locale"
      :value="search"
      @gcdsInput="updateSearch"
    />

    <section class="agreement-results">
      <div ref="resultHeading" role="status" tabindex="-1">
        <gcds-heading tag="h2">{{ rows.length ? count : copy.results }}</gcds-heading>
      </div>
      <gcds-table v-if="rows.length" :lang="locale" :columns.prop="columns" :data.prop="rows">
        <div v-for="(agreement, index) in results" :key="agreement.id" :slot="`cell-${index}-identity`" class="agreement-identity">
          <NuxtLink v-slot="{ href, navigate }" :to="portalPath(`/agreements/${agreement.id}`)" custom>
            <a :href="href ?? undefined" @click="navigate">{{ agreement.title[locale] }}</a>
          </NuxtLink>
          <span>{{ agreement.reference }}</span>
          <span>{{ copy.subjects }}</span>
        </div>
      </gcds-table>
      <template v-else>
        <div class="empty-column-headings" aria-hidden="true">
          <span v-for="column in columns" :key="column.field">{{ column.header }}</span>
        </div>
        <gcds-notice
          class="empty-notice"
          :lang="locale"
          notice-role="info"
          notice-title-tag="h3"
          :notice-title="copy.none"
        >
          <gcds-text margin-bottom="0">{{ copy.noneHint }}</gcds-text>
        </gcds-notice>
        <gcds-button size="small" button-role="secondary" @gcdsClick="clearSearch">{{ copy.clear }}</gcds-button>
      </template>
      <gcds-text size="small" text-role="secondary" margin-top="300">{{ copy.scope }}</gcds-text>
    </section>
  </template>
</template>

<style scoped>
.agreement-search { display: block; max-width: 47rem; }
.agreement-results { margin-top: var(--gcds-spacing-500); }
.empty-column-headings {
  display: grid;
  grid-template-columns: 20fr 24fr repeat(3, 19fr);
  border-bottom: var(--gcds-table-header-cell-border-width) solid var(--gcds-table-header-cell-border-color);
  font: var(--gcds-table-font);
  font-weight: 700;
}
.empty-column-headings span { padding: var(--gcds-table-cell-padding-desktop); }
.empty-column-headings span:nth-child(n+3) { text-align: end; }
.empty-notice { display: block; margin-block: var(--gcds-spacing-300); }

@media (width < 48em) {
  .empty-column-headings { display: none; }
}

.agreement-identity { display: grid; gap: var(--gcds-spacing-50); }
.agreement-identity span { font-weight: 400; }
</style>

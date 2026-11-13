<script setup lang="ts">
import { formatMoney } from '../../domain/money'
const portal = usePortal()
const { locale, localize, localePath } = useLocale()
const search = ref('')
const agreements = computed(() => {
  const query = search.value.trim().toLocaleLowerCase(locale.value)
  return portal.agreements.value.filter(agreement => `${localize(agreement.title)} ${agreement.reference}`.toLocaleLowerCase(locale.value).includes(query))
})
function searchChanged(event: Event) {
  const target = event.target
  if (target && 'value' in target && typeof target.value === 'string') search.value = target.value
}
function path(id: string) { return localePath(`/agreements/${id}?organization=${portal.organization.value?.id ?? ''}`) }
</script>

<template>
  <div>
    <h1 class="page-heading">{{ locale === 'fr' ? 'Ententes' : 'Agreements' }}</h1>
    <p class="page-intro">{{ locale === 'fr' ? 'Consultez les ententes pour lesquelles votre organisation vous a accordé un accès.' : 'View agreements your organization has given you access to.' }}</p>
    <form role="search" :aria-label="locale === 'fr' ? 'Rechercher une entente' : 'Search agreements'" @submit.prevent>
    <gcds-input input-id="agreement-search" name="agreement-search" :label="locale === 'fr' ? 'Rechercher une entente' : 'Search agreements'" :hint="locale === 'fr' ? 'Titre ou numéro de référence' : 'Title or reference number'" :value="search" :lang="locale" @gcdsInput="searchChanged" />
    </form>
    <p role="status" class="result-count">{{ agreements.length }} {{ locale === 'fr' ? (agreements.length > 1 ? 'ententes' : 'entente') : (agreements.length === 1 ? 'agreement' : 'agreements') }}</p>
    <ul v-if="agreements.length" class="record-list">
      <li v-for="agreement in agreements" :key="agreement.id" class="record-row agreement-row">
        <p class="metadata">{{ agreement.reference }}</p>
        <h2><NuxtLink :to="path(agreement.id)">{{ localize(agreement.title) }}</NuxtLink></h2>
        <p>{{ localize(agreement.description) }}</p>
        <p class="metadata">{{ locale === 'fr' ? 'Valeur de l’entente' : 'Agreement value' }}: {{ formatMoney(agreement.value, locale) }}</p>
      </li>
    </ul>
    <div v-else class="empty-state">
      <p>{{ search ? (locale === 'fr' ? 'Aucune entente ne correspond à votre recherche.' : 'No agreements match your search.') : (locale === 'fr' ? 'Aucune entente accessible dans cette organisation. Un administrateur peut vous accorder un accès par sujet.' : 'No accessible agreements in this organization. An administrator can grant you access by subject.') }}</p>
      <gcds-button type="button" v-if="search" button-role="secondary" :lang="locale" @gcdsClick="search = ''">{{ locale === 'fr' ? 'Effacer la recherche' : 'Clear search' }}</gcds-button>
    </div>
  </div>
</template>

<style scoped>
.result-count { margin-top: 1.25rem; }
.record-list { list-style: none; padding: 0; }
.agreement-row { padding-block: 1.5rem; border-bottom: 1px solid #d6d9dc; }
h2 { margin: .4rem 0 .65rem; font-size: 1.45rem; }
</style>

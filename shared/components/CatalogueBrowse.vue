<script setup lang="ts">
defineProps<{
  locale: 'en' | 'fr'
  searchId: string
  searchLabel: string
  countLabel: string
  filterLabel: string
  inlineSearch?: boolean
  collapsed?: boolean
  resultCount?: number
  groups: { key: string; label: string; options: { value: string; label: string }[]; selected: string[] }[]
}>()
const keyword = defineModel<string>({ required: true })
defineEmits<{ clear: []; change: [key: string, selected: string[]]; submit: [] }>()
function search(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') keyword.value = event.detail
}
</script>

<template>
  <div class="funding-catalogue" :class="{ 'funding-catalogue-inline': inlineSearch }">
    <form class="funding-search" novalidate @submit.prevent="$emit('submit')">
      <gcds-input :input-id="searchId" :name="searchId" :lang="locale"
        :label="searchLabel" :value="keyword" validate-on="other" @gcdsInput="search" />
    </form>
    <CatalogueSearchSidebar v-if="!inlineSearch" :locale="locale" :collapsed="collapsed" :result-count="resultCount" :count-label="countLabel"
      :label="filterLabel" :groups="groups" @clear="$emit('clear')" @change="(key, selected) => $emit('change', key, selected)">
      <slot name="filters" />
    </CatalogueSearchSidebar>
    <div class="funding-results">
      <template v-if="inlineSearch">
        <gcds-button v-if="keyword" type="button" button-role="secondary" size="small" :lang="locale" @gcdsClick="$emit('clear')">
          {{ locale === 'fr' ? 'Effacer la recherche' : 'Clear search' }}
        </gcds-button>
        <p v-if="resultCount !== undefined" role="status">{{ countLabel }} <strong>{{ resultCount }}</strong></p>
      </template>
      <slot name="sort" />
      <slot />
    </div>
  </div>
</template>

<style scoped>
.funding-catalogue {
  display: grid;
  grid-template-columns: minmax(12rem, 1fr) minmax(0, 2.3fr);
  grid-template-areas: 'filters search' 'filters results';
  grid-template-rows: auto 1fr;
  gap: 1rem 2.5rem;
}

.funding-search { grid-area: search; display: block; min-width: 0; margin: 0; }
.funding-catalogue :deep(.funding-filters) { grid-area: filters; }
.funding-results { grid-area: results; }
.funding-results > :slotted(gcds-select) { display: block; max-width: 17rem; }
@media (width < 48em) {
  .funding-catalogue { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'search' 'filters' 'results'; grid-template-rows: auto; }
}
.funding-catalogue-inline { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'search' 'results'; grid-template-rows: auto; }
</style>

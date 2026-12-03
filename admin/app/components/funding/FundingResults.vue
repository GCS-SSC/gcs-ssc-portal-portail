<script setup lang="ts" generic="Item">
import { productionCopy } from '~/locales/production'

defineProps<{
  catalogue?: boolean
  items: readonly Item[]
  itemKey: (item: Item) => string
  empty: string
  label: string
  page: number
  more: boolean
}>()
const emit = defineEmits<{ page: [number] }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
</script>

<template>
  <p v-if="!items.length" class="empty" role="status">{{ empty }}</p>
  <ul v-else :class="catalogue ? 'catalogue-items' : 'agency-results'">
    <li v-for="item in items" :key="itemKey(item)"><slot :item="item" /></li>
  </ul>
  <nav v-if="page > 1 || more" class="production-actions catalogue-pager" :aria-label="label">
    <gcds-button v-if="page > 1" :lang="locale" button-role="secondary" @gcdsClick="emit('page', page - 1)">{{ copy.previousPage }}</gcds-button>
    <span>{{ copy.pageNumber }} {{ page }}</span>
    <gcds-button v-if="more" :lang="locale" button-role="secondary" @gcdsClick="emit('page', page + 1)">{{ copy.nextPage }}</gcds-button>
  </nav>
</template>

<style scoped>
.empty { color: var(--gcds-text-secondary); padding-block: var(--gcds-spacing-200); border-block-start: 1px solid var(--gcds-border-default); }
.catalogue-items, .agency-results { list-style: none; margin: 0; padding: 0; }
.agency-results > li { border-block-start: 1px solid var(--gcds-border-default); padding-block: var(--gcds-spacing-250); }
.agency-results :deep(a) { display: inline-flex; align-items: center; min-block-size: 44px; overflow-wrap: anywhere; }
.catalogue-pager { margin-block: var(--gcds-spacing-200) var(--gcds-spacing-400); }
</style>

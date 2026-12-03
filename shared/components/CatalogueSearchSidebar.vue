<script setup lang="ts">
const props = defineProps<{
  locale: 'en' | 'fr'
  collapsed?: boolean
  resultCount?: number
  countLabel: string
  label: string
  groups: { key: string; label: string; options: { value: string; label: string }[]; selected: string[] }[]
}>()
const emit = defineEmits<{ clear: []; change: [filter: string, selected: string[]] }>()
const t = (en: string, fr: string) => props.locale === 'fr' ? fr : en

function choose(filter: string, event: Event) {
  const value: unknown = event instanceof CustomEvent ? event.detail : null
  if (Array.isArray(value)) emit('change', filter, value.filter(item => typeof item === 'string'))
}
</script>

<template>
  <aside class="funding-filters" :aria-label="label">
    <h2>{{ t('Search results', 'Résultats de recherche') }}</h2>
    <p v-if="resultCount !== undefined" role="status">{{ countLabel }} <strong>{{ resultCount }}</strong></p>
    <gcds-button type="button" button-role="secondary" size="small" @click="emit('clear')">{{ t('Clear all filters', 'Effacer tous les filtres') }}</gcds-button>
    <slot />
    <gcds-details v-for="group in groups" :key="group.key" :details-title="group.label" :lang="locale" :open="!collapsed">
      <gcds-checkboxes v-if="group.options.length"
        :name="`catalogue-${group.key}`"
        :legend="group.label"
        hide-legend
        :lang="locale"
        :options="JSON.stringify(group.options.map(option => ({ ...option, id: `${group.key}-${encodeURIComponent(option.value)}` })))"
        :value.prop="group.selected"
        @gcdsChange="choose(group.key, $event)"
      />
      <p v-else>{{ t('No filter options available.', 'Aucune option de filtre disponible.') }}</p>
    </gcds-details>
  </aside>
</template>

<style scoped>
.funding-filters gcds-details { display: block; margin-block-start: 1.25rem; }
.funding-filters h2 { margin-block-start: 0; }
</style>

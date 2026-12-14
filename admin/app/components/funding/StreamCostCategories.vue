<script setup lang="ts">
import StreamCostCategory from './StreamCostCategory.vue'
import { displayRecordId } from 'portal-portail-record-ids'
import type { WorkspaceTableState } from '../../../../shared/workspaceTable'
import type { FundingRecord } from '~/domain/agencyFunding'
import { fundingCopy } from '~/locales/funding'
import { productionCopy } from '~/locales/production'

const props = defineProps<{
  categories: readonly FundingRecord[]
  records: readonly FundingRecord[]
  budgetedCategoryIds: readonly string[]
  editable: boolean
  initialState?: WorkspaceTableState
}>()
const emit = defineEmits<{
  edit: [event: Event, item: FundingRecord]
  remove: [event: Event, item: FundingRecord]
  addLine: [event: Event, categoryId: string]
  stateChange: [state: WorkspaceTableState]
}>()
const { locale } = useLocale()
const copy = computed(() => fundingCopy[locale.value])
const production = computed(() => productionCopy[locale.value])
const columns = computed(() => [{ field: 'name', header: copy.value.kinds.category, slotted: true }])
const actions = {
  edit: (event: Event, item: FundingRecord) => emit('edit', event, item),
  remove: (event: Event, item: FundingRecord) => emit('remove', event, item),
  addLine: (event: Event, id: string) => emit('addLine', event, id),
}
const rows = computed(() => {
  const grouped = new Map<string, FundingRecord[]>()
  for (const item of props.records) {
    if (item.kind !== 'streamLineItem' || !item.parentId) continue
    const lines = grouped.get(item.parentId) ?? []
    lines.push(item)
    grouped.set(item.parentId, lines)
  }
  const used = new Set(props.budgetedCategoryIds)
  return props.categories.map(category => {
    const lines = grouped.get(category.id) ?? []
    const id = displayRecordId('record', category.id)
    return {
      group: { category, lines, id, budgeted: used.has(category.id) },
      name: [category.title[locale.value], category.title[locale.value === 'en' ? 'fr' : 'en'], id,
        ...lines.flatMap(line => [line.title.en, line.title.fr])].join(' '),
    }
  })
})
</script>

<template>
  <p v-if="!rows.length" class="empty">{{ copy.noCategories }}</p>
  <div v-else-if="rows.length <= 10" class="categories">
    <StreamCostCategory v-for="{ group } in rows" :key="group.category.id" v-bind="group" :editable="editable" v-on="actions" />
  </div>
  <WorkspaceTable v-else :locale="locale" :caption="production.streamCostCategories" :columns="columns" :rows="rows"
    :row-key="row => row.group.category.id" :initial-state="initialState" @state-change="emit('stateChange', $event)">
    <template #name="{ row }">
      <StreamCostCategory v-bind="row.group" :editable="editable" v-on="actions" />
    </template>
  </WorkspaceTable>
</template>

<style scoped>
.categories { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gcds-spacing-300); }
.empty { color: var(--gcds-text-secondary); padding-block: var(--gcds-spacing-200); border-block-start: 1px solid var(--gcds-border-default); }
</style>

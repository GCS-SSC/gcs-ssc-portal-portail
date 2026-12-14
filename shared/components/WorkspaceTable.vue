<script setup lang="ts" generic="Row extends object">
import { computed, useTemplateRef, watch } from 'vue'
import { readTableState } from '../workspaceTable'
import type { WorkspaceTableState } from '../workspaceTable'

type Column = { field: string; header: string; rowHeader?: boolean; sort?: boolean; slotted?: boolean }

const props = defineProps<{
  locale: 'en' | 'fr'
  caption: string
  columns: Column[]
  rows: Row[]
  rowKey?: (row: Row) => string | number
  mode?: 'browse' | 'plain'
  actionsLabel?: string
  initialState?: WorkspaceTableState
}>()
const emit = defineEmits<{ stateChange: [state: WorkspaceTableState] }>()
defineSlots<{ [field: string]: (props: { row: Row; index: number }) => unknown }>()
const browse = computed(() => props.mode !== 'plain')
const columns = computed(() => {
  const fields = props.columns.map(column => {
    const sort = props.initialState?.sorting?.find(item => item.id === column.field)
    return sort ? { ...column, sortDirection: sort.desc ? 'desc' : 'asc' } : column
  })
  if (props.actionsLabel) fields.push({ field: 'actions', header: props.actionsLabel, sort: false, slotted: true })
  return fields
})
const cells = computed(() => columns.value.filter(column => column.slotted))
const table = useTemplateRef<HTMLElement>('table')
watch(table, (element, _previous, onCleanup) => {
  const value = props.initialState?.filterValue
  const shadow = element?.shadowRoot
  if (!element || !('filterValue' in element) || !value || !shadow) return
  if (shadow.querySelector('table')) {
    element.filterValue = value
    return
  }
  const observer = new MutationObserver(() => {
    if (!shadow.querySelector('table')) return
    observer.disconnect()
    element.filterValue = value
  })
  observer.observe(shadow, { childList: true, subtree: true })
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

function remember(event: Event) {
  if (!browse.value || !(event instanceof CustomEvent)) return
  const state = readTableState(event.detail)
  if (state) emit('stateChange', state)
}
</script>

<template>
  <gcds-table ref="table" :lang="locale" :columns.prop="columns" :data.prop="rows"
    :filter="browse" :sort="browse" :pagination="browse" :pagination-size-options.prop="[10, 25, 50]"
    :pagination-size="initialState?.pageSize ?? 10" :pagination-current-page="initialState?.page ?? 1"
    @gcdsTableStateChange="remember">
    <gcds-sr-only slot="caption" tag="span">{{ caption }}</gcds-sr-only>
    <template v-for="column in cells" :key="column.field">
      <div v-for="(row, index) in rows" :key="rowKey?.(row) ?? index"
        :class="{ 'row-actions': column.field === 'actions' }" :slot="`cell-${index}-${column.field}`">
        <slot :name="column.field" :row="row" :index="index" />
      </div>
    </template>
  </gcds-table>
</template>

<style scoped>
gcds-table { display: block; max-inline-size: 100%; }
.row-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--gcds-spacing-100); }
.row-actions :slotted(gcds-button) { flex: 0 0 auto; white-space: nowrap; overflow-wrap: normal; }
.row-actions :slotted(gcds-button)::part(button) { white-space: nowrap; overflow-wrap: normal; }
</style>

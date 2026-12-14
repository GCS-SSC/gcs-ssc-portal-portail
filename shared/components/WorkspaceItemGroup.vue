<script setup lang="ts" generic="Item">
import { useId } from 'vue'

defineProps<{
  title: string
  reference?: string
  note?: string
  items: readonly Item[]
  itemKey: (item: Item) => string | number
  itemsLabel: string
  emptyLabel: string
}>()
defineSlots<{
  actions?(): unknown
  item(props: { item: Item }): unknown
  'item-actions'?(props: { item: Item }): unknown
}>()
const headingId = useId()
const listHeadingId = useId()
</script>

<template>
  <div class="item-group" role="group" :aria-labelledby="headingId">
    <div class="group-heading">
      <div>
        <h3 :id="headingId">{{ title }}</h3>
        <div v-if="reference || note" class="metadata">
          <span v-if="reference" class="reference">{{ reference }}</span>
          <span v-if="note">{{ note }}</span>
        </div>
      </div>
      <div v-if="$slots.actions" class="actions"><slot name="actions" /></div>
    </div>
    <div class="items">
      <p v-if="!items.length">{{ emptyLabel }}</p>
      <template v-else>
        <h4 :id="listHeadingId">{{ itemsLabel }} ({{ items.length }})</h4>
        <ul :aria-labelledby="listHeadingId">
          <li v-for="item in items" :key="itemKey(item)">
            <div class="item-content"><slot name="item" :item="item" /></div>
            <div v-if="$slots['item-actions']" class="actions"><slot name="item-actions" :item="item" /></div>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style scoped>
.item-group { container-type: inline-size; overflow-wrap: anywhere; }
.group-heading, li, .actions, .metadata { display: flex; align-items: center; flex-wrap: wrap; gap: var(--gcds-spacing-100); }
.group-heading, li { justify-content: space-between; gap: var(--gcds-spacing-150); }
.group-heading { background: var(--gcds-bg-light); padding: 1rem 1.25rem; }
.group-heading > div:first-child, .item-content { flex: 1 1 12rem; }
h3, h4, p, ul { margin: 0; }
.metadata, h4, p { font: var(--gcds-font-text-small); color: var(--gcds-text-secondary); }
.metadata { margin-block-start: .25rem; column-gap: 1rem; }
.reference, .actions :slotted(gcds-button) { white-space: nowrap; }
.items { padding: 1rem 1.25rem 0; }
h4 { font-weight: 700; }
p { padding-block-end: 1rem; }
ul { list-style: none; padding: 0; }
li { padding-block: .75rem; }
li + li { border-block-start: 1px solid var(--gcds-border-default); }
@container (width < 32rem) {
  .group-heading, .items { padding-inline: .75rem; }
  .group-heading > div:first-child, .item-content { flex-basis: 100%; }
}
</style>

<script setup lang="ts">
import { manualBudgetCurrency } from '~/domain/agreement-budget'
import { fundingCopy } from '~/locales/funding'

const props = defineProps<{
  title: string
  locale: 'en' | 'fr'
  editable: boolean
  pending: boolean
  editing: boolean
  canAddLine: boolean
  actionsLabel: string
  lines: { id: string; category: string; line: string; cents: number }[]
}>()
const emit = defineEmits<{ edit: [event: Event, id: string]; add: [event: Event]; remove: [event: Event, id: string] }>()
const copy = computed(() => fundingCopy[props.locale])
const money = computed(() => new Intl.NumberFormat(props.locale === 'fr' ? 'fr-CA' : 'en-CA', {
  style: 'currency', currency: manualBudgetCurrency,
}))
const columns = computed(() => [
  { field: 'category', header: copy.value.kinds.category, rowHeader: true },
  { field: 'line', header: copy.value.budgetLine },
  { field: 'allocated', header: copy.value.budgetAllocation },
])
const rows = computed(() => props.lines.map(line => ({
  id: line.id, category: line.category, line: line.line, allocated: money.value.format(line.cents / 100),
})))
const total = computed(() => money.value.format(props.lines.reduce((cents, line) => cents + line.cents, 0) / 100))
</script>

<template>
  <section class="agreement-budget" :aria-label="title">
    <h3>{{ title }}</h3>
    <dl v-if="lines.length" class="budget-total">
      <dt>{{ copy.budgetTotal }}</dt>
      <dd>{{ total }}</dd>
    </dl>
    <WorkspaceTable v-if="lines.length" mode="plain" :locale="locale" :caption="title" :columns="columns" :rows="rows"
      :row-key="row => row.id" :actions-label="editable ? actionsLabel : undefined">
      <template #actions="{ row: line }">
        <gcds-button type="button" button-role="secondary" size="small"
          :lang="locale" :disabled="pending" :aria-label="`${copy.edit} · ${line.line}`"
          @gcdsClick="emit('edit', $event, line.id)">{{ copy.editLineItem }}</gcds-button>
        <gcds-button type="button" button-role="danger" size="small" :lang="locale" :disabled="pending || editing"
          :aria-label="`${copy.deleteLineItem} · ${line.line}`" @gcdsClick="emit('remove', $event, line.id)">{{ copy.deleteLineItem }}</gcds-button>
      </template>
    </WorkspaceTable>
    <p v-else-if="!editable || canAddLine">{{ copy.noBudgetLines }}</p>
    <p v-if="editable && !canAddLine">{{ copy.needsStreamCategory }} <slot name="category-setup" /></p>
    <div v-if="editable" class="budget-line-actions">
      <gcds-button type="button" button-role="secondary" size="small" :lang="locale" :disabled="pending || !canAddLine"
        @gcdsClick="emit('add', $event)">{{ copy.addLineItem }}</gcds-button>
    </div>
    <slot />
  </section>
</template>

<style scoped>
h3 { margin-block-start: 0; }
.budget-total { display: flex; flex-wrap: wrap; gap: .5rem 1rem; margin-block: 1rem; }
.budget-total dt { font-weight: 700; }
.budget-total dd { margin: 0; }
.budget-line-actions { margin-block-start: var(--gcds-spacing-200); }
</style>

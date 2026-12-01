<script setup lang="ts">
import type { EntryNode, EntryOwner, EntryRenderNode, EntryRow, QuestionNode } from '../survey/entry-layout'
defineProps<{ nodes: readonly EntryRenderNode[]; locale: 'en' | 'fr'; readonly?: boolean;
  entryId: (key: string) => string; actionId: (key: string) => string;
  entryLegend: (node: EntryNode) => string; rowLabel: (row: EntryRow) => string }>()
const emit = defineEmits<{ remove: [owner: EntryOwner, event: MouseEvent]; continuation: [row: EntryRow, event: MouseEvent] }>()
defineSlots<{ question(props: { node: QuestionNode }): unknown }>()
</script>

<template>
  <template v-for="node in nodes" :key="node.kind === 'entry' ? node.key : node.id">
    <slot v-if="node.kind !== 'entry'" name="question" :node="node" />
    <gcds-fieldset v-else :id="entryId(node.key)" :data-entry-key="node.key" :data-entry-row="node.row.domKey" class="survey-entry"
      :legend="entryLegend(node)" :hint="node.group.description?.[locale]" legend-size="h5" :lang="locale">
      <p v-if="node.action.kind === 'continuation'" class="entry-continuation">
        {{ locale === 'fr' ? 'Suite de l’entrée.' : 'Continued entry.' }}
        <a v-if="!readonly" :href="`#${actionId(node.row.domKey)}`" @click="emit('continuation', node.row, $event)">{{ rowLabel(node.row) }}: {{ locale === 'fr' ? 'Actions de l’entrée' : 'Entry actions' }}</a>
      </p>
      <SurveyEntryNodes :nodes="node.children" :locale="locale" :readonly="readonly" :entry-id="entryId" :action-id="actionId" :entry-legend="entryLegend" :row-label="rowLabel"
        @remove="(owner, event) => emit('remove', owner, event)" @continuation="(row, event) => emit('continuation', row, event)">
        <template #question="scope"><slot name="question" v-bind="scope" /></template>
      </SurveyEntryNodes>
      <div v-if="!readonly && node.action.kind === 'primary'" :id="actionId(node.row.domKey)" :data-entry-row="node.row.domKey" :data-entry-place="node.key"
        class="entry-actions" role="group" tabindex="-1" :aria-label="entryLegend(node)">
        <gcds-button type="button" button-role="secondary" size="small" @click="emit('remove', node.row.owner, $event)">{{ locale === 'fr' ? 'Retirer l’entrée' : 'Remove entry' }} {{ node.row.ordinal }}</gcds-button>
      </div>
    </gcds-fieldset>
  </template>
</template>

<style scoped>
.survey-entry { display: block; min-inline-size: 0; margin-block: 1rem; }
.survey-entry:focus-within, .entry-actions:focus { outline: 3px solid #303fc5; outline-offset: 4px; }
.entry-continuation { max-inline-size: var(--gcds-text-character-limit); }
.entry-continuation a { display: inline-flex; align-items: center; min-block-size: 44px; max-inline-size: 100%; overflow-wrap: anywhere; }
.entry-actions { margin-block: .5rem; }
</style>

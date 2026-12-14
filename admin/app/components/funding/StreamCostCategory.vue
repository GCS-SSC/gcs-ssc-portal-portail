<script setup lang="ts">
import type { FundingRecord } from '~/domain/agencyFunding'
import { fundingCopy } from '~/locales/funding'

defineProps<{
  category: FundingRecord
  id: string
  lines: readonly FundingRecord[]
  budgeted: boolean
  editable: boolean
}>()
const emit = defineEmits<{
  edit: [event: Event, item: FundingRecord]
  remove: [event: Event, item: FundingRecord]
  addLine: [event: Event, categoryId: string]
}>()
const { locale } = useLocale()
const copy = computed(() => fundingCopy[locale.value])
</script>

<template>
  <WorkspaceItemGroup :title="category.title[locale]" :reference="id" :note="budgeted ? copy.categoryUsed : undefined"
    :items="lines" :item-key="line => line.id" :items-label="copy.streamLines" :empty-label="copy.noStreamLines">
    <template v-if="editable" #actions>
      <gcds-button type="button" size="small" button-role="secondary" :lang="locale"
        @gcdsClick="emit('addLine', $event, category.id)">{{ copy.addStreamLine }}<gcds-sr-only tag="span"> · {{ category.title[locale] }}</gcds-sr-only></gcds-button>
      <gcds-button type="button" size="small" button-role="secondary" :lang="locale"
        @gcdsClick="emit('edit', $event, category)">{{ copy.editLineItem }}<gcds-sr-only tag="span"> · {{ category.title[locale] }}</gcds-sr-only></gcds-button>
      <gcds-button v-if="!budgeted && !lines.length" type="button" size="small" button-role="secondary" :lang="locale"
        @gcdsClick="emit('remove', $event, category)">{{ copy.deleteLineItem }}<gcds-sr-only tag="span"> · {{ category.title[locale] }}</gcds-sr-only></gcds-button>
    </template>
    <template #item="{ item }">{{ item.title[locale] }}</template>
    <template v-if="editable" #item-actions="{ item: line }">
      <gcds-button type="button" size="small" button-role="secondary" :lang="locale"
        @gcdsClick="emit('edit', $event, line)">{{ copy.editLineItem }}<gcds-sr-only tag="span"> · {{ line.title[locale] }}</gcds-sr-only></gcds-button>
      <gcds-button type="button" size="small" button-role="secondary" :lang="locale"
        @gcdsClick="emit('remove', $event, line)">{{ copy.deleteLineItem }}<gcds-sr-only tag="span"> · {{ line.title[locale] }}</gcds-sr-only></gcds-button>
    </template>
  </WorkspaceItemGroup>
</template>

<script setup lang="ts">
import type { BudgetConfig } from '@gcs-ssc-portal-portail/forms'
import { budgetCostLabels } from '../../../../shared/forms/vendor/grant-fields'
import { fundingCatalogue } from '~/domain/agencyFunding'
import type { FundingRecord } from '~/domain/agencyFunding'
import { agencyBusinessPath } from '~/domain/production'
import { missingCalculationSource, selectBudgetStreams } from '~/domain/grantSettings'
import { grantSettings } from '~/locales/grantSettings'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; locale: 'en' | 'fr'; invalid: boolean; budget: BudgetConfig }>()
const costLabels = computed(() => budgetCostLabels(props.budget, props.locale))
const copy = computed(() => grantSettings[props.locale])
const records = shallowRef<FundingRecord[]>()
const failure = ref<ReturnType<typeof adminFailure>>()
const attempt = ref(0)
const streams = computed(() => records.value?.filter(record => record.kind === 'stream') ?? [])
const options = computed(() => {
  const programs = new Map(records.value?.filter(record => record.kind === 'program').map(record => [record.id, record.title[props.locale]]))
  return JSON.stringify(streams.value.map((stream, index) => ({
    id: 'grant-stream-' + index, value: stream.id, label: stream.title[props.locale], hint: programs.get(stream.parentId ?? ''),
  })))
})
const selected = computed(() => props.budget.sourceStreamIds ?? [])
const message = computed(() => {
  if (!selected.value.length) return props.invalid ? copy.value.chooseStream : ''
  if (!props.budget.costItems.length) return copy.value.invalidStreams
  return missingCalculationSource(props.budget) ? copy.value.missingSource : ''
})
watch([() => props.agencyId, attempt], async ([agencyId], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  failure.value = undefined
  records.value = undefined
  props.budget.categories = []
  try {
    const result = await adminRequest(agencyBusinessPath(agencyId) + '/catalogue', fundingCatalogue)
    if (!current || !props.budget.sourceStreamIds) return
    records.value = result.records
    selectBudgetStreams(props.budget, result.records, selected.value)
  } catch (error) {
    if (current) failure.value = adminFailure(error)
  }
}, { immediate: true })
</script>

<template>
  <div v-if="failure" role="alert">
    <AdminRequestError :code="failure" />
  </div>
  <p v-else-if="!records" role="status">{{ copy.loadingStreams }}</p>
  <p v-else-if="!streams.length" role="status">{{ copy.noStreams }}</p>
  <template v-else>
    <gcds-error-message v-if="message" :lang="locale" message-id="grant-streams">{{ message }}</gcds-error-message>
    <gcds-checkboxes :lang="locale" name="grant-streams" :legend="copy.streams" :hint="copy.streamHint"
      :options="options" required validate-on="other" :value.prop="selected" :aria-invalid="Boolean(message)" :aria-describedby="message ? 'error-message-grant-streams' : undefined"
      @gcdsChange="selectBudgetStreams(budget, records, $event.detail)" />
    <div v-if="budget.categories.length" class="cost-preview">
      <h5>{{ copy.preview }}</h5>
      <ul>
        <li v-for="category in budget.categories" :key="category.id">
          <strong>{{ costLabels.categories.get(category.id) }}</strong>
          <ul>
            <li v-for="item in budget.costItems.filter(cost => cost.categoryId === category.id)" :key="item.id">
              {{ costLabels.items.get(item.id) }}
            </li>
          </ul>
        </li>
      </ul>
    </div>
  </template>
  <gcds-button v-if="failure || records && (!streams.length || selected.length && message)" type="button"
    button-role="secondary" @click="attempt++">{{ copy.retry }}</gcds-button>
</template>

<style scoped>
.cost-preview { overflow-wrap: anywhere; }
</style>

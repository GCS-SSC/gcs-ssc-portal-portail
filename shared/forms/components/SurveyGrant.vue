<script setup lang="ts">
import { computed, nextTick } from 'vue'
import { formatMoney } from '@gcs-ssc-portal-portail/forms/money'
import SurveyGrantInput from './SurveyGrantInput.vue'
import { fundingFields } from '../vendor/grant-fields'
import { grantConfigurationReady } from '@gcs-ssc-portal-portail/forms'
import type { GrantIssue, SurveyQuestion } from '@gcs-ssc-portal-portail/forms'
import { useGrantElement } from '../vendor/grant-editor'
import { grantMessages } from '../grants-copy'

const props = defineProps<{
  question: Extract<SurveyQuestion, { type: 'budget' | 'activities' }>
  fieldId: string
  modelValue: string
  locale: 'en' | 'fr'
  readonly?: boolean
  error: string
}>()
const legend = computed(() => {
  const required = props.locale === 'fr' ? 'obligatoire' : 'required'
  return props.question.label[props.locale] + (!props.readonly && props.question.required ? ` (${required})` : '')
})
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
let sequence = 0
function createId() {
  let id: string
  do { id = `r_${++sequence}` } while (editor.rows.value.some(row => row.id === id || ('otherFunding' in row && row.otherFunding.some(source => source.id === id))))
  return id
}
const editor = useGrantElement({
  question: () => props.question, value: () => props.modelValue, locale: () => props.locale,
  showErrors: () => Boolean(props.error), disabled: () => Boolean(props.readonly),
  createId, onChange: value => emit('update:modelValue', value)
})
const { rows, totals } = editor
async function addEntry(rowId?: string) {
  if (rowId) editor.addFunding(rowId)
  else editor.add()
  await nextTick()
  const parent = document.getElementById(rowId ? `${props.fieldId}-${rowId}` : props.fieldId)
  const field = parent?.querySelector(':scope > gcds-fieldset:last-of-type > .grant-fields > :first-child')
  requestAnimationFrame(() => field?.shadowRoot?.querySelector<HTMLElement>('input, select')?.focus())
}

async function removeEntry(rowId: string, sourceId?: string) {
  if (sourceId) editor.removeFunding(rowId, sourceId)
  else editor.remove(rowId)
  await nextTick()
  const parent = document.getElementById(sourceId ? `${props.fieldId}-${rowId}` : props.fieldId)
  const add = parent?.querySelector(':scope > gcds-button.grant-add')
  requestAnimationFrame(() => add?.shadowRoot?.querySelector('button')?.focus())
}

const copy = computed<Record<string, string>>(() => grantMessages[props.locale])
const configured = computed(() => grantConfigurationReady(props.question))
function message(code?: GrantIssue['code']) { return code ? copy.value[`grantError_${code}`] : undefined }
function choices(items: { id: string; label: { en: string; fr: string } }[], name: string) {
  return JSON.stringify(items.map(item => ({ id: `${name}-${item.id}`, label: item.label[props.locale], value: item.id })))
}
</script>

<template>
  <gcds-fieldset legend-size="h4" :id="fieldId" :legend="legend" :hint="question.hint?.[locale]" :lang="locale">
    <gcds-error-message v-if="error" :message-id="`${fieldId}-error`" :lang="locale">{{ error }}</gcds-error-message>
    <p v-if="!configured">{{ copy.grantNotConfigured }}</p>
    <p v-if="!rows.length">{{ copy.grantEmpty }}</p>
    <gcds-fieldset legend-size="h5" v-for="(row, index) in rows" :key="row.id" :id="`${fieldId}-${row.id}`" :legend="(copy[question.type === 'budget' ? 'grantCostEntry' : 'grantActivityEntry'] ?? '').replace('{number}', String(index + 1))" :lang="locale">
      <div class="grant-fields">
        <SurveyGrantInput v-for="input in editor.fields(row)" :key="input.label" :name="`${fieldId}-${row.id}-${input.path}`" :input="input" :currency="'currency' in row ? row.currency : undefined" :label="copy[input.label] ?? input.label" :locale="locale" :readonly="readonly" :error="message(editor.error(index, input.path))" @change="editor.change(row.id, input.path, $event)" />
      </div>
      <template v-if="question.type === 'activities' && 'outcomeIds' in row">
        <template v-for="selection in [{ field: 'outcomeIds' as const, label: copy.grantOutcomes, items: question.config.outcomes, required: question.config.requireOutcomes }, { field: 'responsiblePartyIds' as const, label: copy.grantParties, items: question.config.responsibleParties, required: question.config.requireResponsibleParties }]" :key="selection.field">
          <dl v-if="readonly"><dt>{{ selection.label }}</dt><dd>{{ selection.items.filter(item => row[selection.field].includes(item.id)).map(item => item.label[locale]).join(', ') || '—' }}</dd></dl>
          <gcds-checkboxes v-else-if="selection.items.length" :legend="selection.label" :name="`${fieldId}-${row.id}-${selection.field}`" :lang="locale" :options="choices(selection.items, `${fieldId}-${row.id}-${selection.field}`)" :value.prop="row[selection.field]" :required="selection.required" :error-message="message(editor.error(index, selection.field))" validate-on="other" @gcdsChange="editor.choose(row.id, selection.field, $event.detail)" />
        </template>
      </template>
      <template v-if="question.type === 'budget' && 'otherFunding' in row">
        <gcds-fieldset legend-size="h5" v-for="(source, sourceIndex) in row.otherFunding" :key="source.id" :id="`${fieldId}-${row.id}-${source.id}`" :legend="`${copy.grantOtherFunding} ${sourceIndex + 1}`" :lang="locale">
          <div class="grant-fields">
            <SurveyGrantInput v-for="input in fundingFields(question.config, source, locale)" :key="input.path" :name="`${fieldId}-${row.id}-${source.id}-${input.path}`" :input="input" :currency="'currency' in row ? row.currency : undefined" :label="copy[input.label] ?? input.label" :locale="locale" :readonly="readonly" :error="message(editor.error(index, `otherFunding.${sourceIndex}.${input.path}`))" @change="editor.changeFunding(row.id, source.id, input.path, $event)" />
          </div>
          <gcds-button v-if="!readonly" type="button" size="small" button-role="secondary" @click="removeEntry(row.id, source.id)">{{ copy.grantRemoveFunding }}</gcds-button>
        </gcds-fieldset>
        <gcds-button v-if="!readonly && question.config.fundingSubtypes.length && row.otherFunding.length < 50" type="button" size="small" button-role="secondary" class="grant-add" @click="addEntry(row.id)">{{ copy.grantAddFunding }}</gcds-button>
      </template>
      <gcds-button v-if="!readonly" type="button" size="small" button-role="secondary" @click="removeEntry(row.id)">{{ copy.grantRemoveEntry }} {{ index + 1 }}</gcds-button>
    </gcds-fieldset>
    <gcds-button v-if="!readonly && configured && rows.length < question.config.maxRows" type="button" button-role="secondary" size="small" class="grant-add" @click="addEntry()">{{ question.type === 'budget' ? copy.grantAddBudget : copy.grantAddActivity }}</gcds-button>
    <template v-if="question.type === 'budget' && totals.length">
      <h4>{{ copy.grantSummary }}</h4>
      <dl v-for="total in totals" :key="`${total.fiscalYearId}-${total.currency}`">
        <dt>{{ question.config.fiscalYears.find(year => year.id === total.fiscalYearId)?.label[locale] }} · {{ total.currency }}</dt>
        <dd v-for="[label, value] in [[copy.grantTotalCost, total.totalCost], [copy.grantProgramFunding, total.programFunding], [copy.grantOtherFunding, total.otherFunding], [copy.grantGap, total.gap], [copy.grantStackingTotal, total.stacking], [copy.grantCostSharingTotal, total.costSharing]]" :key="label">{{ label }} {{ formatMoney(value ?? '', locale, total.currency) }}</dd>
      </dl>
    </template>
  </gcds-fieldset>
</template>

<style scoped>
dd { margin-inline-start: 0; overflow-wrap: anywhere; }
.grant-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); gap: .75rem; }
gcds-button { margin: .5rem .5rem .5rem 0; }
</style>

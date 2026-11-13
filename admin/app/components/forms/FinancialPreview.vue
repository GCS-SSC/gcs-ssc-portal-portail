<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { emptyClaimAnswer, emptyForecastAnswer, financialAdvisories, financialIssues, financialPeriods, readClaimAnswer, readForecastAnswer } from '../../survey'
import type { ClaimAnswer, ClaimQuestion, ForecastAnswer, ForecastQuestion } from '../../survey'
import { financialDisplayMessage } from '../../survey/presentation'
import { formsCopy } from '../../locales/forms'

const props = defineProps<{ question: ClaimQuestion | ForecastQuestion; modelValue: string; fieldId: string; showErrors: boolean; language: 'en' | 'fr' }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const locale = computed(() => props.language)
const copy = computed(() => formsCopy[locale.value])
const root = ref<HTMLElement | null>(null)
const claim = computed(() => readClaimAnswer(props.modelValue) ?? emptyClaimAnswer())
const forecast = computed(() => readForecastAnswer(props.modelValue) ?? emptyForecastAnswer(props.question.config))
const periods = computed(() => financialPeriods(props.question.config))
const claimPeriods = computed(() => financialPeriods({ ...props.question.config, cadence: 'monthly' }))
const issues = computed(() => props.showErrors ? financialIssues(props.question, props.modelValue) : [])
const messages = computed(() => [...new Set(issues.value.map(issue => financialDisplayMessage({ issue, currency: props.question.config.currency, locale: locale.value })))])
const advisoryMessages = computed(() => props.showErrors
  ? [...new Set(financialAdvisories(props.question, props.modelValue).map(issue => financialDisplayMessage({ issue, currency: props.question.config.currency, locale: locale.value })))]
  : [])
const combinations = computed(() => props.question.config.categories.flatMap(category => category.subsections.map(subsection => ({
  value: `${category.id}:${subsection.id}`, categoryId: category.id, subsectionId: subsection.id,
  label: `${category.label[locale.value]} / ${subsection.label[locale.value]}`,
}))))
const forecastRequired = computed(() => props.question.required || forecast.value.rows.some(row => row.amounts.some(amount => amount.trim())))
const formatter = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }))

function value(event: Event) {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
function monthLabel(period: string) { return formatter.value.format(new Date(`${period}-01T00:00:00Z`)) }
function periodLabel(period: string, index: number) {
  if (props.question.config.cadence !== 'quarterly') return monthLabel(period)
  const end = new Date(`${period}-01T00:00:00Z`)
  end.setUTCMonth(end.getUTCMonth() + 2)
  return `${copy.value.quarter} ${index + 1}: ${monthLabel(period)} – ${formatter.value.format(end)}`
}
function errorFor(...paths: string[]) {
  const issue = issues.value.find(item => paths.includes(item.path) && ['required', 'choice', 'money', 'negative', 'period'].includes(item.code))
  return issue ? financialDisplayMessage({ issue, currency: props.question.config.currency, locale: locale.value }) : ''
}
function saveClaim(answer: ClaimAnswer) { emit('update:modelValue', JSON.stringify(answer)) }
function saveForecast(answer: ForecastAnswer) { emit('update:modelValue', JSON.stringify(answer)) }
function updateClaim(index: number, property: 'amount' | 'description', next: string) {
  saveClaim({ ...claim.value, rows: claim.value.rows.map((row, rowIndex) => rowIndex === index ? { ...row, [property]: next } : row) })
}
function chooseBudget(index: number, next: string) {
  const selected = combinations.value.find(combination => combination.value === next)
  saveClaim({ ...claim.value, rows: claim.value.rows.map((row, rowIndex) => rowIndex === index ? { ...row, categoryId: selected?.categoryId ?? '', subsectionId: selected?.subsectionId ?? '' } : row) })
}
function setPeriod(property: 'periodStart' | 'periodEnd', event: Event) {
  const raw = value(event)
  if (!/^\d+$/.test(raw)) return
  const next = Number(raw)
  if (next >= 0 && next < claimPeriods.value.length) saveClaim({ ...claim.value, [property]: next })
}
async function addExpense() {
  if (claim.value.rows.length >= 200) return
  let sequence = claim.value.rows.length + 1
  while (claim.value.rows.some(row => row.id === `r_${sequence}`)) sequence++
  const id = `r_${sequence}`
  saveClaim({ ...claim.value, rows: [...claim.value.rows, { id, categoryId: '', subsectionId: '', description: '', amount: '' }] })
  await nextTick()
  document.getElementById(`${props.fieldId}-${id}-budget`)?.focus()
}
async function removeExpense(id: string) {
  saveClaim({ ...claim.value, rows: claim.value.rows.filter(row => row.id !== id) })
  await nextTick()
  document.getElementById(`${props.fieldId}-add-expense`)?.focus()
}
function updateForecast(rowIndex: number, periodIndex: number, next: string) {
  saveForecast({ ...forecast.value, rows: forecast.value.rows.map((row, index) => index === rowIndex ? { ...row, amounts: row.amounts.map((amount, period) => period === periodIndex ? next : amount) } : row) })
}
function combinationLabel(categoryId: string, subsectionId: string) { return combinations.value.find(item => item.categoryId === categoryId && item.subsectionId === subsectionId)?.label ?? copy.value.choose }
</script>

<template>
  <fieldset :id="fieldId" ref="root" class="financial-preview" tabindex="-1" :aria-describedby="`${fieldId}-help${messages.length ? ` ${fieldId}-errors` : ''}${advisoryMessages.length ? ` ${fieldId}-advisories` : ''}`">
    <legend>{{ question.label[locale] }} <span v-if="question.required">({{ copy.required }})</span></legend>
    <p :id="`${fieldId}-help`">{{ question.config.currency }}. {{ copy.amountHelp }}</p>
    <p v-if="question.hint">{{ question.hint[locale] }}</p>
    <gcds-error-message v-if="messages.length" :id="`${fieldId}-errors`" :message-id="`${fieldId}-error-message`" :lang="locale"><ul><li v-for="message in messages" :key="message">{{ message }}</li></ul></gcds-error-message>
    <gcds-notice v-if="advisoryMessages.length" :id="`${fieldId}-advisories`" notice-role="warning" :notice-title="copy.balanceAdvisoryTitle" notice-title-tag="h3" :lang="locale" role="status" aria-live="polite"><ul><li v-for="message in advisoryMessages" :key="message">{{ message }}</li></ul></gcds-notice>
    <template v-if="question.type === 'claim'">
      <div class="periods">
        <gcds-select :select-id="`${fieldId}-period-start`" :name="`${fieldId}-period-start`" :label="copy.periodStart" :value="String(claim.periodStart)" :lang="locale" validate-on="other" @gcdsChange="setPeriod('periodStart', $event)"><option v-for="(period, index) in claimPeriods" :key="period" :value="String(index)">{{ monthLabel(period) }}</option></gcds-select>
        <gcds-select :select-id="`${fieldId}-period-end`" :name="`${fieldId}-period-end`" :label="copy.periodEnd" :value="String(claim.periodEnd)" :error-message="errorFor('periodEnd')" :lang="locale" validate-on="other" @gcdsChange="setPeriod('periodEnd', $event)"><option v-for="(period, index) in claimPeriods" :key="period" :value="String(index)">{{ monthLabel(period) }}</option></gcds-select>
      </div>
      <gcds-select :select-id="`${fieldId}-final`" :name="`${fieldId}-final`" :label="copy.finalClaim" :value="claim.isFinal ? 'yes' : 'no'" :lang="locale" validate-on="other" @gcdsChange="saveClaim({ ...claim, isFinal: value($event) === 'yes' })"><option value="yes">{{ copy.yes }}</option><option value="no">{{ copy.no }}</option></gcds-select>
      <fieldset v-for="(row, index) in claim.rows" :key="row.id" class="expense">
        <legend>{{ copy.expense }} {{ index + 1 }}</legend>
        <gcds-select :id="`${fieldId}-${row.id}-budget`" :select-id="`${fieldId}-${row.id}-budget`" :name="`${fieldId}-${row.id}-budget`" :label="copy.budgetCombination" :hint="row.categoryId && row.subsectionId ? combinationLabel(row.categoryId, row.subsectionId) : undefined" :value="`${row.categoryId}:${row.subsectionId}`" :error-message="errorFor(`rows.${index}.categoryId`, `rows.${index}.subsectionId`)" :lang="locale" required validate-on="other" @gcdsChange="chooseBudget(index, value($event))"><option value=":">{{ copy.choose }}</option><option v-for="combination in combinations" :key="combination.value" :value="combination.value">{{ combination.label }}</option></gcds-select>
        <gcds-input :input-id="`${fieldId}-${row.id}-description`" :name="`${fieldId}-${row.id}-description`" :label="copy.description" :value="row.description" :error-message="errorFor(`rows.${index}.description`)" :lang="locale" required maxlength="2000" validate-on="other" @gcdsInput="updateClaim(index, 'description', value($event))" />
        <gcds-input :input-id="`${fieldId}-${row.id}-amount`" :name="`${fieldId}-${row.id}-amount`" :label="`${copy.amount} (${question.config.currency})`" :value="row.amount" :error-message="errorFor(`rows.${index}.amount`)" :lang="locale" required inputmode="decimal" maxlength="30" validate-on="other" @gcdsInput="updateClaim(index, 'amount', value($event))" />
        <gcds-button type="button" button-role="secondary" size="small" @click="removeExpense(row.id)">{{ copy.removeExpense }} {{ index + 1 }}: {{ question.label[locale] }}</gcds-button>
      </fieldset>
      <gcds-button :id="`${fieldId}-add-expense`" type="button" button-role="secondary" :disabled="claim.rows.length >= 200" @click="addExpense">{{ copy.addExpense }}</gcds-button>
    </template>
    <template v-else>
      <p>{{ question.config.cadence === 'quarterly' ? copy.quarterly : copy.monthly }}</p>
      <section v-for="(row, rowIndex) in forecast.rows" :key="`${row.categoryId}:${row.subsectionId}`" class="forecast-row">
        <h4>{{ combinationLabel(row.categoryId, row.subsectionId) }}</h4>
        <div class="forecast-periods">
          <gcds-input v-for="(period, periodIndex) in periods" :key="period" :input-id="`${fieldId}-amount-${rowIndex}-${periodIndex}`" :name="`${fieldId}-amount-${rowIndex}-${periodIndex}`" :label="periodLabel(period, periodIndex)" :value="row.amounts[periodIndex] ?? ''" :error-message="errorFor(`rows.${rowIndex}.amounts.${periodIndex}`)" :required="forecastRequired" :lang="locale" inputmode="decimal" maxlength="30" validate-on="other" @gcdsInput="updateForecast(rowIndex, periodIndex, value($event))" />
        </div>
      </section>
    </template>
  </fieldset>
</template>

<style scoped>
.financial-preview, .expense { min-width: 0; border: 1px solid #b8bfc5; padding: 1rem; }
legend { font-weight: 700; padding-inline: .35rem; max-width: 100%; overflow-wrap: anywhere; }
p { max-inline-size: var(--gcds-text-character-limit, 65ch); }
gcds-input, gcds-select { display: block; max-width: 100%; margin-block: 1.25rem; }
.expense, .forecast-row { margin-block: 1.5rem; }
h4 { font: var(--gcds-heading-h6-desktop); overflow-wrap: anywhere; }
.periods { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.forecast-periods { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5rem 1.5rem; }
.forecast-periods gcds-input { align-self: end; margin-block: .5rem; }
@media (width < 60em) { .forecast-periods { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (width < 44em) { .forecast-periods, .periods { grid-template-columns: minmax(0, 1fr); } }
</style>

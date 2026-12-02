<script setup lang="ts">
import SurveyCurrencyInput from './SurveyCurrencyInput.vue'
import { computed, nextTick, ref } from 'vue'
import { emptyClaimAnswer, emptyForecastAnswer, readClaimAnswer, readForecastAnswer, financialPeriods, financialAdvisories, financialIssues, presentFinancialMessage, financialTotal, parseMoneyDraft, centsText } from '../index'
import type { ClaimQuestion, ForecastQuestion, ClaimAnswer, ForecastAnswer } from '../index'
import { displayCurrencyInput, formatMoney } from '../money'
import type { ErrorBoundary } from '../useLocalErrorIndex'
import type { ControlBinding, FinancialProjection, GroupBinding } from '../error-presentation'
const props = defineProps<{ question: ClaimQuestion | ForecastQuestion; modelValue: string; locale: 'en' | 'fr'; readonly?: boolean; showErrors?: boolean; fieldId: string; errorBoundary?: ErrorBoundary }>()
const financialRoot = ref<HTMLElement | null>(null)
const vErrorControl = props.errorBoundary?.control ?? {}
const vErrorGroup = props.errorBoundary?.group ?? {}
const addButton = ref<HTMLElement | null>(null)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const t = (en: string, fr: string) => props.locale === 'fr' ? fr : en
const claim = computed(() => readClaimAnswer(props.modelValue) ?? emptyClaimAnswer())
const forecast = computed(() => readForecastAnswer(props.modelValue) ?? emptyForecastAnswer(props.question.config))
const periods = computed(() => financialPeriods(props.question.config))
const claimPeriods = computed(() => financialPeriods({ ...props.question.config, cadence: 'monthly' }))
const monthFormatter = computed(() => new Intl.DateTimeFormat(props.locale === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }))
const monthLabel = (period: string | undefined) => period
  ? monthFormatter.value.format(new Date(`${period}-01T00:00:00Z`))
  : t('Not answered', 'Sans réponse')
function periodLabel(period: string, index: number) {
  if (props.question.config.cadence !== 'quarterly') return monthLabel(period)
  const start = new Date(`${period}-01T00:00:00Z`)
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 2)
  return `${t('Quarter', 'Trimestre')} ${index + 1} (${monthFormatter.value.formatRange(start, end)})`
}
function amountLabel(raw: string | undefined) {
  const amount = parseMoneyDraft(raw ?? '')
  if (amount.kind === 'blank') return t('Not answered', 'Sans réponse')
  if (amount.kind === 'invalid') return `${t('Invalid amount', 'Montant invalide')}: ${displayCurrencyInput(raw ?? '', props.locale)}`
  return formatMoney(centsText(amount.cents), props.locale, props.question.config.currency)
}
const combinations = computed(() => props.question.config.categories.flatMap(category => category.subsections.map(subsection => ({
  value: `${category.id}:${subsection.id}`, categoryId: category.id, subsectionId: subsection.id,
  label: `${category.label[props.locale]} / ${subsection.label[props.locale]}`,
  lineItems: subsection.lineItems ?? []
}))))
const selectedCombination = (categoryId: string, subsectionId: string) => combinations.value.find(item => item.categoryId === categoryId && item.subsectionId === subsectionId)
const comboLabel = (categoryId: string, subsectionId: string) => selectedCombination(categoryId, subsectionId)?.label ?? t('Choose a budget combination', 'Choisissez une combinaison budgétaire')
const lineItemLabel = (row: ClaimAnswer['rows'][number]) => selectedCombination(row.categoryId, row.subsectionId)?.lineItems.find(item => item.id === row.lineItemId)?.label[props.locale]
const total = computed(() => financialTotal(props.question, props.modelValue))
const issues = computed(() => props.showErrors && !props.readonly ? financialIssues(props.question, props.modelValue) : [])
const issueMessage = (issue: typeof issues.value[number]) => presentFinancialMessage({ issue, locale: props.locale, currency: props.question.config.currency })
const messages = computed(() => [...new Set(issues.value.map(issueMessage))])
const advisories = computed(() => props.showErrors && !props.readonly
  ? [...new Set(financialAdvisories(props.question, props.modelValue).map(issueMessage))]
  : [])
const configuration = computed(() => JSON.stringify(props.question.config))
const financialGroup = computed<GroupBinding>(() => ({ kind: 'financial', question: props.fieldId,
  label: props.question.label[props.locale], raw: props.modelValue, configuration: configuration.value,
  currency: props.question.config.currency, issues: issues.value }))
function errorFor(...paths: string[]): FinancialProjection {
  const matching = issues.value.filter(issue => paths.includes(issue.path))
  const local = matching.filter(issue => ['required', 'money', 'negative', 'choice', 'period'].includes(issue.code))
  return { message: local[0] ? issueMessage(local[0]) : '', local, matching }
}
const reportingLabel = computed(() => `${monthLabel(claimPeriods.value[claim.value.periodStart])} – ${monthLabel(claimPeriods.value[claim.value.periodEnd])}`)
type FinancialControl = Extract<ControlBinding, { kind: 'financial' }>
const periodControl = computed<FinancialControl>(() => ({ kind: 'financial', identity: { kind: 'claim-period', question: props.fieldId },
  raw: props.modelValue, configuration: configuration.value, context: [reportingLabel.value], budget: null, projection: errorFor('periodEnd') }))
function rowControl(input: { row: ClaimAnswer['rows'][number]; index: number; part: 'budget' | 'line' | 'description' | 'amount'; paths: string[] }): FinancialControl {
  const budget = { key: JSON.stringify([input.row.categoryId, input.row.subsectionId]), label: comboLabel(input.row.categoryId, input.row.subsectionId) }
  return { kind: 'financial', identity: { kind: 'claim-row', question: props.fieldId, row: input.row.id, part: input.part },
    raw: props.modelValue, configuration: configuration.value, context: [budget.label, `${t('Expense', 'Dépense')} ${input.index + 1}`, reportingLabel.value],
    budget, projection: errorFor(...input.paths) }
}
function forecastControl(row: ForecastAnswer['rows'][number], period: string, rowIndex: number, index: number): FinancialControl {
  const budget = { key: JSON.stringify([row.categoryId, row.subsectionId]), label: comboLabel(row.categoryId, row.subsectionId) }
  return { kind: 'financial', identity: { kind: 'forecast', question: props.fieldId, category: row.categoryId,
    subsection: row.subsectionId, cadence: props.question.config.cadence === 'quarterly' ? 'quarterly' : 'monthly', period },
    raw: props.modelValue, configuration: configuration.value, context: [budget.label], budget,
    projection: errorFor(`rows.${rowIndex}.amounts.${index}`) }
}
function value(event: Event): string {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
function saveClaim(answer: ClaimAnswer) { emit('update:modelValue', JSON.stringify(answer)) }
function saveForecast(answer: ForecastAnswer) { emit('update:modelValue', JSON.stringify(answer)) }
function updateClaim(index: number, property: 'description' | 'amount' | 'lineItemId', next: string) {
  saveClaim({ ...claim.value, rows: claim.value.rows.map((row, rowIndex) => rowIndex === index ? { ...row, [property]: next } : row) })
}
function updateCombination(index: number, next: string) {
  const combination = combinations.value.find(item => item.value === next)
  saveClaim({ ...claim.value, rows: claim.value.rows.map((row, rowIndex) => rowIndex === index
    ? { ...row, categoryId: combination?.categoryId ?? '', subsectionId: combination?.subsectionId ?? '', lineItemId: '' } : row) })
}
async function addClaim() {
  let next = claim.value.rows.length + 1
  while (claim.value.rows.some(row => row.id === `r_${next}`)) next++
  saveClaim({ ...claim.value, rows: [...claim.value.rows, { id: `r_${next}`, categoryId: '', subsectionId: '', description: '', amount: '' }] })
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  const host = Array.from(financialRoot.value?.querySelectorAll('gcds-select') ?? []).find(element => element.getAttribute('select-id') === `${props.fieldId}-r_${next}-budget`)
  host?.shadowRoot?.querySelector('select')?.focus()
}
async function removeClaim(id: string) {
  saveClaim({ ...claim.value, rows: claim.value.rows.filter(row => row.id !== id) })
  await nextTick()
  addButton.value?.shadowRoot?.querySelector('button')?.focus()
}
function updateForecast(rowIndex: number, periodIndex: number, next: string) {
  saveForecast({ ...forecast.value, rows: forecast.value.rows.map((row, index) => index === rowIndex
    ? { ...row, amounts: row.amounts.map((amount, period) => period === periodIndex ? next : amount) } : row) })
}
</script>

<template>
  <fieldset v-error-group="financialGroup" tabindex="-1" ref="financialRoot" class="survey-financial" :aria-describedby="[!readonly ? `${fieldId}-financial-help` : '', messages.length ? `${fieldId}-financial-error` : '', advisories.length ? `${fieldId}-financial-advisories` : ''].filter(Boolean).join(' ') || undefined">
    <legend>{{ question.label[locale] }} <span v-if="question.required && !readonly">{{ t('(required)', '(obligatoire)') }}</span></legend>
    <p v-if="!readonly" :id="`${fieldId}-financial-help`">{{ t('Amounts in', 'Montants en') }} {{ question.config.currency }}. {{ t('Use a period for cents, for example 1,234.56.', 'Utilisez une virgule pour les cents, par exemple 1 234,56.') }} {{ t('Enter 0 for no expenditure. Leave unfinished amounts blank; blanks are not zero.', 'Saisissez 0 en l’absence de dépense. Laissez les montants incomplets vides; une case vide ne vaut pas zéro.') }}</p>
    <gcds-error-message v-if="messages.length" :id="`${fieldId}-financial-error`" :message-id="`${fieldId}-financial-errors`" :lang="locale"><ul><li v-for="message in messages" :key="message">{{ message }}</li></ul></gcds-error-message>
    <p v-if="question.hint" :lang="locale">{{ question.hint[locale] }}</p>
    <gcds-notice v-if="advisories.length" :id="`${fieldId}-financial-advisories`" notice-role="warning"
      :notice-title="t('Budget balance advisory', 'Avis sur le solde budgétaire')" notice-title-tag="h3" :lang="locale" role="status">
      <ul><li v-for="advisory in advisories" :key="advisory">{{ advisory }}</li></ul>
    </gcds-notice>
    <template v-if="question.type === 'claim'">
      <div class="survey-periods" v-if="!readonly">
        <gcds-select validate-on="other" :lang="locale" :select-id="`${fieldId}-start`" :name="`${fieldId}-start`" :label="t('Reporting period starts', 'Début de la période de déclaration')" :value="String(claim.periodStart)" @gcdsChange="saveClaim({ ...claim, periodStart: Number(value($event)) })">
          <option v-for="(period, index) in claimPeriods" :key="period" :value="index">{{ monthLabel(period) }}</option>
        </gcds-select>
        <gcds-select v-error-control="periodControl" validate-on="other" :lang="locale" :select-id="`${fieldId}-end`" :name="`${fieldId}-end`" :label="t('Reporting period ends', 'Fin de la période de déclaration')" :error-message="periodControl.projection.message" :value="String(claim.periodEnd)" @gcdsChange="saveClaim({ ...claim, periodEnd: Number(value($event)) })">
          <option v-for="(period, index) in claimPeriods" :key="period" :value="index">{{ monthLabel(period) }}</option>
        </gcds-select>
      </div>
      <p v-else>{{ t('Reporting period', 'Période de déclaration') }}: {{ monthLabel(claimPeriods[claim.periodStart]) }} – {{ monthLabel(claimPeriods[claim.periodEnd]) }}</p>
      <fieldset v-for="(row, index) in claim.rows" :key="row.id" class="survey-claim-row">
        <legend>{{ t('Expense', 'Dépense') }} {{ index + 1 }}</legend>
        <template v-if="readonly"><dl><dt>{{ t('Budget combination', 'Combinaison budgétaire') }}</dt><dd>{{ comboLabel(row.categoryId, row.subsectionId) }}</dd><template v-if="lineItemLabel(row)"><dt>{{ t('Line item', 'Poste budgétaire') }}</dt><dd>{{ lineItemLabel(row) }}</dd></template><dt>{{ t('Description', 'Description') }}</dt><dd>{{ row.description }}</dd><dt>{{ t('Amount', 'Montant') }}</dt><dd>{{ amountLabel(row.amount) }}</dd></dl></template>
        <template v-else>
          <template v-for="control in [rowControl({ row, index, part: 'budget', paths: [`rows.${index}.categoryId`, `rows.${index}.subsectionId`] })]" :key="`${row.id}-budget`">
          <gcds-select v-error-control="control" validate-on="other" :lang="locale" :select-id="`${fieldId}-${row.id}-budget`" :name="`${fieldId}-${row.id}-budget`" :label="t('Budget combination', 'Combinaison budgétaire')" :hint="selectedCombination(row.categoryId, row.subsectionId)?.label" :error-message="control.projection.message" required :value="`${row.categoryId}:${row.subsectionId}`" @gcdsChange="updateCombination(index, value($event))">
            <option value=":">{{ t('Choose a budget combination', 'Choisissez une combinaison budgétaire') }}</option>
            <option v-for="combination in combinations" :key="combination.value" :value="combination.value">{{ combination.label }}</option>
          </gcds-select>
          </template>
          <template v-for="control in [rowControl({ row, index, part: 'line', paths: [`rows.${index}.lineItemId`] })]" :key="`${row.id}-line`">
          <gcds-select v-error-control="control" validate-on="other" v-if="combinations.find(item => item.categoryId === row.categoryId && item.subsectionId === row.subsectionId)?.lineItems.length" :lang="locale" :select-id="`${fieldId}-${row.id}-line`" :name="`${fieldId}-${row.id}-line`" :label="t('Line item', 'Poste budgétaire')" :error-message="control.projection.message" :value="row.lineItemId ?? ''" required @gcdsChange="updateClaim(index, 'lineItemId', value($event))"><option value="">{{ t('Choose a line item', 'Choisissez un poste budgétaire') }}</option><option v-for="item in combinations.find(item => item.categoryId === row.categoryId && item.subsectionId === row.subsectionId)?.lineItems" :key="item.id" :value="item.id">{{ item.label[locale] }}</option></gcds-select>
          </template>
          <template v-for="control in [rowControl({ row, index, part: 'description', paths: [`rows.${index}.description`] })]" :key="`${row.id}-description`">
          <gcds-input v-error-control="control" validate-on="other" :lang="locale" :input-id="`${fieldId}-${row.id}-description`" :name="`${fieldId}-${row.id}-description`" :label="t('Expense description', 'Description de la dépense')" :error-message="control.projection.message" :value="row.description" required @gcdsInput="updateClaim(index, 'description', value($event))" />
          </template>
          <template v-for="control in [rowControl({ row, index, part: 'amount', paths: [`rows.${index}.amount`] })]" :key="`${row.id}-amount`">
          <SurveyCurrencyInput v-error-control="control" :locale="locale" :field-id="`${fieldId}-${row.id}-amount`" :label="`${t('Amount', 'Montant')} (${question.config.currency})`" :currency="question.config.currency" :error="control.projection.message" :maxlength="30" :value="row.amount" required @change="updateClaim(index, 'amount', $event)" />
          </template>
          <gcds-button type="button" button-role="danger" size="small" @click="removeClaim(row.id)">{{ t('Remove expense', 'Retirer la dépense') }} {{ index + 1 }}</gcds-button>
        </template>
      </fieldset>
      <p v-if="!claim.rows.length">{{ t('No expenses added.', 'Aucune dépense ajoutée.') }}</p>
      <gcds-button v-if="!readonly && claim.rows.length < 200" ref="addButton" type="button" button-role="secondary" size="small" @click="addClaim">{{ t('Add expense', 'Ajouter une dépense') }}</gcds-button>
      <gcds-radios validate-on="other" v-if="!readonly" :lang="locale" :name="`${fieldId}-final`" :legend="t('Is this the final claim?', 'S’agit-il de la demande finale?')" :value="String(claim.isFinal)" :options="JSON.stringify([{ id: `${fieldId}-final-yes`, value: 'true', label: t('Yes', 'Oui'), checked: claim.isFinal }, { id: `${fieldId}-final-no`, value: 'false', label: t('No', 'Non'), checked: !claim.isFinal }])" @gcdsChange="saveClaim({ ...claim, isFinal: value($event) === 'true' })" />
      <p v-else>{{ t('Final claim', 'Demande finale') }}: {{ claim.isFinal ? t('Yes', 'Oui') : t('No', 'Non') }}</p>
    </template>
    <template v-else>
      <p>{{ question.config.cadence === 'quarterly' ? t('Quarterly forecast · 4 periods', 'Prévisions trimestrielles · 4 périodes') : t('Monthly forecast · 12 periods', 'Prévisions mensuelles · 12 périodes') }}</p>
      <fieldset v-for="(row, rowIndex) in forecast.rows" :key="`${row.categoryId}:${row.subsectionId}`" class="survey-forecast-row">
        <legend>{{ comboLabel(row.categoryId, row.subsectionId) }}</legend>
        <dl v-if="readonly" class="survey-forecast-grid"><div v-for="(period, index) in periods" :key="period"><dt>{{ periodLabel(period, index) }}</dt><dd>{{ amountLabel(row.amounts[index]) }}</dd></div></dl>
        <div v-else class="survey-forecast-grid">
          <template v-for="(period, index) in periods" :key="period"><template v-for="control in [forecastControl(row, period, rowIndex, index)]" :key="period">
          <SurveyCurrencyInput v-error-control="control" :locale="locale" :field-id="`${fieldId}-${rowIndex}-${index}`" :label="`${periodLabel(period, index)} (${question.config.currency})`" :currency="question.config.currency" :error="control.projection.message" :maxlength="30" :value="row.amounts[index] ?? ''" required @change="updateForecast(rowIndex, index, $event)" />
          </template></template>
        </div>
      </fieldset>
    </template>
    <p class="survey-total" aria-live="polite">Total: <strong>{{ total === null ? (readonly ? t('Total unavailable', 'Total indisponible') : t('Complete all amounts to calculate', 'Remplissez tous les montants pour calculer')) : amountLabel(total) }}</strong></p>
  </fieldset>
</template>

<style scoped>
.survey-financial{border:0;padding:0;min-width:0}.survey-financial>legend{font-size:1.25rem;font-weight:700}.survey-financial p{max-width:70ch}.survey-periods{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.5rem}.survey-claim-row,.survey-forecast-row{border:1px solid #b8bfc5;padding:1.25rem;margin:1.5rem 0;min-width:0}.survey-claim-row legend,.survey-forecast-row legend{font-weight:700;padding:0 .5rem}.survey-forecast-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem;align-items:end}.survey-total{border-top:2px solid #26374a;padding-top:1rem}dt{font-weight:700}dd{margin:0 0 1rem;overflow-wrap:anywhere}gcds-input,gcds-select,gcds-radios{display:block;margin-bottom:1rem;min-width:0}@media(max-width:700px){.survey-forecast-grid,.survey-periods{grid-template-columns:1fr}.survey-claim-row,.survey-forecast-row{padding:1rem}}
</style>

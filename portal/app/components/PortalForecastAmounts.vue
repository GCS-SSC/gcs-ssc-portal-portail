<script setup lang="ts">
import { forecastLines } from '~/preview/forecast'

const props = defineProps<{ editable?: boolean; corrections?: boolean; revised?: boolean; revisionEdit?: boolean; budget: number; paid: number }>()
const emit = defineEmits<{ editTravel: [] }>()
const amounts = defineModel<Record<string, string[]>>({ required: true })
const travel = defineModel<string>('travel', { required: true })
const { locale } = usePortalLocale()
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }
const quarter = ref(2)
const lineId = ref(props.revisionEdit ? 'travel' : 'staff')
const editor = useTemplateRef('editor')
const monthlyDate = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }))
const months = computed(() => Array.from({ length: 12 }, (_, index) => monthlyDate.value.format(new Date(Date.UTC(2026, index + 3)))))
const monthIndexes = computed(() => [0, 1, 2].map(index => index + quarter.value * 3))
const money = computed(() => new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const quarterLabels = computed(() => [
  t('Q1 · Apr–Jun', 'T1 · avr.–juin'), t('Q2 · Jul–Sep', 'T2 · juill.–sept.'),
  t('Q3 · Oct–Dec', 'T3 · oct.–déc.'), t('Q4 · Jan–Mar', 'T4 · janv.–mars')
])
const visibleLines = computed(() => forecastLines.filter(line => props.revised || line.id !== 'travel'))
const current = computed(() => visibleLines.value.find(line => line.id === lineId.value) ?? visibleLines.value[0])

function cents(value: string | undefined) {
  if (!value || !/^\d+(?:[.,]\d{1,2})?$/.test(value.trim())) return undefined
  const [whole = '0', fraction = ''] = value.trim().split(/[.,]/)
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(result) ? result : undefined
}
function format(cents: number) { return money.value.format(cents / 100) }
function total(id: string, start = 0, end = 12) {
  return (amounts.value[id] ?? []).slice(start, end).reduce((sum, value) => sum + (cents(value) ?? 0), 0)
}
const forecastTotal = computed(() => visibleLines.value.reduce((sum, line) => sum + total(line.id), 0))
const columns = computed(() => [
  { field: 'category', header: t('Category', 'Catégorie') },
  { field: 'subcategory', header: t('Subsection / line item', 'Sous-section / poste') },
  ...quarterLabels.value.slice(0, quarter.value).map((_, i) => ({ field: `total${i}`, header: `${t('Q', 'T')}${i + 1} ${t('total', 'total')}` })),
  ...monthIndexes.value.map((index, i) => ({ field: `month${i}`, header: months.value[index]?.split(' ')[0] ?? '' })),
  { field: 'quarter', header: `${t('Q', 'T')}${quarter.value + 1} total` },
  { field: 'actions', header: t('Actions', 'Actions'), slotted: true }
])
const rows = computed(() => visibleLines.value.map(line => ({
  category: t('Program delivery', 'Prestation du programme'),
  subcategory: [...new Set([line.category[locale.value], line.label[locale.value]])].join(' / '),
  ...Object.fromEntries(quarterLabels.value.map((_, i) => [`total${i}`, format(total(line.id, i * 3, (i + 1) * 3))])),
  ...Object.fromEntries(monthIndexes.value.map((index, i) => {
    const amount = cents(amounts.value[line.id]?.[index])
    return [`month${i}`, amount === undefined ? '—' : format(amount)]
  })),
  quarter: format(total(line.id, quarter.value * 3, (quarter.value + 1) * 3))
})))
const periods = Array.from({ length: 12 }, (_, index) => index)
const issues = computed(() => visibleLines.value.flatMap(line =>
  periods.filter(index => cents(amounts.value[line.id]?.[index]) === undefined).map(index => ({ line, index }))
))
defineExpose({ hasErrors: computed(() => issues.value.length > 0) })

function update(line: string, index: number, value: string) {
  const values = [...amounts.value[line] ?? []]
  values[index] = value
  amounts.value = { ...amounts.value, [line]: values }
}
async function openLine(id: string, month?: number) {
  if (props.revised && !props.revisionEdit) {
    if (id === 'travel' && props.editable) emit('editTravel')
    return
  }
  lineId.value = id
  if (month !== undefined) quarter.value = Math.floor(month / 3)
  await nextTick()
  if (month !== undefined) document.getElementById(`forecast-field-${month}`)?.focus()
  else editor.value?.focus()
}
</script>

<template>
  <div class="forecast-amounts">
    <div v-if="corrections && issues.length" class="claim-errors" role="alert">
      <h3>{{ issues.length === 1 ? t('There is 1 problem to correct', 'Il y a 1 problème à corriger') : t(`There are ${issues.length} problems to correct`, `Il y a ${issues.length} problèmes à corriger`) }}</h3>
      <ul>
        <li v-for="{ line, index } in issues" :key="`${line.id}-${index}`">
          <a :href="`#forecast-field-${index}`" @click.prevent="openLine(line.id, index)">{{ line.label[locale] }} · {{ months[index] }} — {{ t('enter an amount.', 'entrez un montant.') }}</a>
        </li>
      </ul>
    </div>
    <template v-if="!revisionEdit">
      <section v-if="!revised" class="claim-section">
        <h3>{{ t('Expected expenditures', 'Dépenses prévues') }}</h3>
        <p class="claim-prose">{{ t('Enter the forecast for the configured fiscal year. Enter an amount for every month, even if the monthly amount is zero.', 'Saisissez les prévisions pour l’exercice configuré. Entrez un montant pour chaque mois, même si le montant est nul.') }}</p>
        <dl class="forecast-budget">
          <div><dt>{{ t('Total budget', 'Budget total') }}</dt><dd>{{ format(budget * 100) }}</dd></div>
          <div><dt>{{ t('Already claimed', 'Déjà réclamé') }}</dt><dd>{{ format(paid * 100) }}</dd></div>
          <div><dt>{{ t('Remaining before this entry', 'Solde avant cette saisie') }}</dt><dd>{{ format((budget - paid) * 100) }}</dd></div>
          <div><dt>{{ t('Baseline as of', 'Référence au') }}</dt><dd>{{ t('Nov 1, 2026', '1er nov. 2026') }}</dd></div>
        </dl>
      </section>
      <section class="claim-section">
        <h3>{{ t('Forecast breakdown', 'Ventilation des prévisions') }}</h3>
        <div class="claim-actions" role="group" :aria-label="t('Fiscal quarter', 'Trimestre financier')">
          <gcds-button v-for="(label, index) in quarterLabels" :key="index" size="small" :button-role="index === quarter ? 'primary' : 'secondary'" :aria-pressed="index === quarter" @gcdsClick="quarter = index">{{ label }}</gcds-button>
        </div>
        <p v-if="!revised" class="claim-small">{{ t('Monthly forecast · April 2026–March 2027 · All amounts in CAD', 'Prévisions mensuelles · Avril 2026 à mars 2027 · Montants en dollars canadiens') }}</p>
        <gcds-table :lang="locale" :columns.prop="columns" :data.prop="rows">
          <div v-for="(line, index) in visibleLines" :key="line.id" :slot="`cell-${index}-actions`">
            <gcds-button v-if="!revised || (line.id === 'travel' && editable)" size="small" button-role="secondary" @gcdsClick="openLine(line.id)">
              {{ editable ? t('Edit', 'Modifier') : t('View', 'Voir') }}<span class="claim-sr-only"> {{ line.label[locale] }}</span>
            </gcds-button>
            <span v-else>—</span>
          </div>
        </gcds-table>
      </section>
      <section v-if="!editable && !revised" class="claim-section">
        <h3>{{ t('Captured monthly amounts · CAD', 'Montants mensuels enregistrés · CAD') }}</h3>
        <gcds-table :lang="locale" :columns.prop="[{ field: 'month', header: t('Month', 'Mois'), rowHeader: true }, ...visibleLines.map(line => ({ field: line.id, header: line.label[locale] }))]" :data.prop="months.map((month, index) => ({ month, ...Object.fromEntries(visibleLines.map(line => [line.id, format(cents(amounts[line.id]?.[index]) ?? 0)])) }))" />
      </section>
    </template>

    <section v-if="current && (!revised || revisionEdit)" class="forecast-line" :class="{ 'claim-change': revisionEdit }">
      <h4 id="forecast-line" ref="editor" tabindex="-1">{{ revisionEdit ? t('Edit forecast line · Travel', 'Modifier le poste de prévision · Déplacements') : corrections ? `${t('Edit amounts', 'Modifier les montants')}: ${current.category[locale]}` : current.label[locale] }}</h4>
      <dl class="claim-facts">
        <dt>{{ t('Cost category', 'Catégorie de coûts') }}</dt><dd>{{ t('Program delivery', 'Prestation du programme') }}</dd>
        <dt>{{ t('Cost subsection', 'Sous-section des coûts') }}</dt><dd>{{ current.category[locale] }}</dd>
        <dt>{{ t('Line', 'Poste') }}</dt><dd>{{ current.label[locale] }}</dd>
      </dl>
      <h4>{{ t('Forecast breakdown', 'Ventilation des prévisions') }} · {{ quarterLabels[quarter] }}</h4>
      <template v-for="index in monthIndexes" :key="index">
        <div v-if="revisionEdit && index === 8" class="claim-change">
          <p>{{ t('Your original submission', 'Votre soumission originale') }}<br><del>$1,200.00</del></p>
          <p>{{ t('Reviewer’s suggestion', 'Suggestion de l’équipe de traitement') }}<br>$600.00</p>
          <gcds-button size="small" button-role="secondary" @gcdsClick="update('travel', 8, '600.00')">{{ t('Use suggestion', 'Utiliser la suggestion') }}</gcds-button>
        </div>
        <gcds-input v-if="editable" :id="`forecast-field-${index}`" class="claim-wide-field" :lang="locale" :input-id="`forecast-month-${index}`" :name="`forecast-month-${index}`" :label="months[index]" :value="amounts[current.id]?.[index]" required validate-on="other" :error-message="corrections && cents(amounts[current.id]?.[index]) === undefined ? t('Enter an amount. Enter 0 for no expenditure.', 'Entrez un montant. Entrez 0 si aucune dépense n’est prévue.') : ''" @gcdsInput="update(current.id, index, $event.detail)" />
        <p v-else>{{ months[index] }} · {{ format(cents(amounts[current.id]?.[index]) ?? 0) }}</p>
      </template>
      <gcds-textarea v-if="revisionEdit" class="claim-wide-field" :lang="locale" textarea-id="travel-explanation" name="travel-explanation" :label="t('Travel explanation', 'Explication des déplacements')" :value.prop="travel" :rows="4" required validate-on="other" @gcdsInput="travel = $event.detail" />
      <dl v-else class="claim-facts">
        <dt>{{ t('Budgeted amount', 'Montant budgété') }}</dt><dd>{{ format(current.budget * 100) }}</dd>
        <dt>{{ t('Remaining balance', 'Solde disponible') }}</dt><dd>{{ format(current.budget * 100 - total(current.id)) }}</dd>
        <dt>{{ t('Forecast total', 'Total prévu') }}</dt><dd>{{ format(total(current.id)) }}</dd>
      </dl>
    </section>
    <p v-if="!revisionEdit" class="claim-small"><strong>{{ t('Forecast total', 'Total des prévisions') }}: CAD {{ format(forecastTotal) }}</strong><br>{{ t('Remaining after this forecast', 'Solde après ces prévisions') }}: CAD {{ format((budget - paid) * 100 - forecastTotal) }}</p>
  </div>
</template>

<style scoped>
.forecast-budget { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: .75rem; padding-block: .65rem; border-block: 1px solid #d6d9dc; }
.forecast-budget dt { font-weight: 700; }
.forecast-budget dd { margin: 0; }
.forecast-line { border-inline-start: 3px solid #507293; padding: 1rem 0 .25rem 1rem; margin-block: 1.5rem; }
.forecast-line :deep(gcds-input) { margin-block: .5rem; }
.forecast-line .claim-change { background: transparent; }
</style>

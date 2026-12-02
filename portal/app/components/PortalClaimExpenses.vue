<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { SurveyCurrencyInput } from '@gcs-ssc-portal-portail/forms/components'
import { invalidCurrencyInput } from '@gcs-ssc-portal-portail/forms/money'
import { claimExpenses } from '~/preview/claim'
import type { ClaimExpenseDraft } from '~/preview/claim'

const props = defineProps<{ variant: string; budget: number; paid: number; editable?: boolean; compact?: boolean; revised?: boolean; snapshot?: ClaimExpenseDraft; period?: { start: string; end: string } }>()
const emit = defineEmits<{ revise: [id: number] }>()
const { locale } = usePortalLocale()
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }

const revisionEdit = computed(() => ['edit-expense-one', 'edit-expense-two'].includes(props.variant))
const revisionList = computed(() => ['revise-claim', 'expense-two-saved'].includes(props.variant))
const category = computed(() => t('Program delivery', 'Prestation du programme'))
const money = computed(() => new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const correction = computed(() => ['expense-corrections', 'expense-three'].includes(props.variant))
const grouped = computed(() => ['grouped-budgets', 'final-register'].includes(props.variant))
const final = computed(() => props.variant === 'final-register')
const supplies = computed(() => t('Supplies', 'Fournitures'))
const lineItem = computed(() => final.value ? supplies.value : t('No line item', 'Aucun poste'))
const emptyFilters = { keyword: '', category: '', subsection: '', lineItem: '' }
const filters = ref({ ...emptyFilters })
const filterOptions = computed(() => [
  { key: 'keyword', label: t('Keyword', 'Mot-clé') },
  { key: 'category', label: t('Category', 'Catégorie'), values: [category.value] },
  { key: 'subsection', label: t('Subsection', 'Sous-section'), values: claimExpenses.slice(0, 2).map(expense => expense.subcategory[locale.value]) },
  { key: 'lineItem', label: t('Line item', 'Poste'), values: [lineItem.value] }
] satisfies { key: keyof typeof emptyFilters; label: string; values?: string[] }[])
const columns = computed(() => [
  { field: 'category', header: t('Category', 'Catégorie') },
  { field: 'subcategory', header: t('Subsection / line item', 'Sous-section / poste') },
  { field: 'description', header: t('Description', 'Description') },
  { field: 'amount', header: t('Amount (CAD)', 'Montant (CAD)'), alignment: 'end' },
  { field: 'actions', header: t('Actions', 'Actions'), slotted: true }
])
const rows = ref<ClaimExpenseDraft['rows']>([])
const selected = ref<number>()
const files = useTemplateRef<{ files: FileList }>('files')
const fileVersion = ref(0)
const nextId = ref(5)
const attachment = ref('')
const start = ref('')
const end = ref('')
const finalClaim = ref('')
const editor = useTemplateRef('editor')
const current = computed(() => rows.value.find(row => row.id === selected.value))
function parseAmount(amount: string) {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(amount.trim())) return undefined
  const [whole = '0', cents = ''] = amount.trim().split(/[.,]/)
  const amountInCents = Number(whole) * 100 + Number(cents.padEnd(2, '0'))
  return Number.isSafeInteger(amountInCents) ? amountInCents : undefined
}
const total = computed(() => rows.value.reduce((sum, row) => sum + (parseAmount(row.amount) ?? 0), 0))
const ready = computed(() => rows.value.length > 0 && rows.value.every(row => row.description.trim() && parseAmount(row.amount) !== undefined))
const available = computed(() => props.budget - props.paid)
function cad(value: number) {
  return t(`CAD $${money.value.format(value)}`, `${money.value.format(value)} $ CA`)
}
const renderedRows = computed(() => {
  const { keyword, category: selectedCategory, subsection, lineItem: selectedLine } = filters.value
  const query = keyword.toLocaleLowerCase(locale.value)

  return rows.value.flatMap(row => {
    const subcategory = claimExpenses[row.subcategory]?.subcategory[locale.value] ?? ''
    const amount = parseAmount(row.amount)
    const displayAmount = amount === undefined ? '—' : money.value.format(amount / 100)
    const displaySubsection = [subcategory, final.value ? lineItem.value : ''].filter(Boolean).join(' / ')
    const matchesKeyword = [category.value, displaySubsection, row.description, displayAmount]
      .some(value => value.toLocaleLowerCase(locale.value).includes(query))
    if (!matchesKeyword || (selectedCategory && selectedCategory !== category.value) ||
      (subsection && subsection !== subcategory) || (selectedLine && selectedLine !== lineItem.value)) return []

    return [{ ...row, category: category.value, subcategory: displaySubsection, amount: displayAmount }]
  })
})
const periodDates = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeZone: 'UTC' }))
const months = computed(() => Array.from({ length: 12 }, (_, index) => {
  const date = new Date(Date.UTC(2026, index + 3))
  return {
    value: date.toISOString().slice(0, 7),
    label: new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
  }
}))
function month(label: string) {
  return months.value.find(option => option.value === label)?.label ?? label
}

watch(locale, () => { filters.value = { ...emptyFilters } })
watch(() => props.variant, variant => {
  filters.value = { ...emptyFilters }
  const count = variant === 'blank' ? 0 : correction.value ? 4 : grouped.value ? 3 : ['submitted-thread', 'submission-received', 'withdraw-confirmation-received'].includes(variant) ? 1 : 2
  rows.value = claimExpenses.slice(0, count).map((row, index) => ({
    id: row.id,
    subcategory: index % 2,
    description: correction.value && index === 1 ? '' : props.revised && variant !== 'revise-claim' && index === 1
      ? t('Large-print handouts for the community workshop', 'Documents en gros caractères pour l’atelier communautaire') : row.description[locale.value],
    amount: correction.value && index === 2 ? '' : props.revised && index === 1 ? (variant === 'revise-claim' ? '325.00' : '300.00') : row.amount
  }))
  const openExpense: Record<string, number> = { 'expense-corrections': 2, 'expense-three': 3, 'edit-expense-two': 2, 'grouped-budgets': 2, 'final-register': 3 }
  const showEditor = ['expenses', 'viewer-expenses', 'edit-expense-one', ...Object.keys(openExpense)].includes(variant)
  selected.value = showEditor ? openExpense[variant] ?? 1 : undefined
  attachment.value = ['blank', 'submitted-thread', 'submission-received', 'withdraw-confirmation-received'].includes(variant) ? '' : props.revised ? 'handouts-receipt.pdf' : 'receipt.pdf'
  start.value = final.value ? '2027-01' : correction.value ? '2026-10' : '2026-04'
  end.value = variant === 'blank' || final.value ? '2027-03' : correction.value ? '2026-12' : grouped.value ? '2026-09' : '2026-06'
  finalClaim.value = final.value ? 'yes' : 'no'
  if (props.snapshot) {
    rows.value = props.snapshot.rows.map(row => ({ ...row }))
    attachment.value = props.snapshot.attachment
    start.value = props.snapshot.start
    end.value = props.snapshot.end
    finalClaim.value = props.snapshot.finalClaim
  }
  nextId.value = Math.max(4, ...rows.value.map(row => row.id)) + 1
  fileVersion.value++
}, { immediate: true })

function snapshot(): ClaimExpenseDraft {
  return { rows: rows.value.map(row => ({ ...row })), attachment: attachment.value, start: start.value, end: end.value, finalClaim: finalClaim.value }
}
defineExpose({ snapshot, ready })

async function edit(id: number) {
  if (revisionList.value) {
    emit('revise', id)
    return
  }
  selected.value = id
  await nextTick()
  editor.value?.focus()
}
function addExpense() {
  const id = nextId.value++
  rows.value.push({ id, subcategory: 0, description: '', amount: '' })
  void edit(id)
}
function remove(id: number) {
  rows.value = rows.value.filter(row => row.id !== id)
  if (selected.value === id) selected.value = undefined
}
function chooseFile() {
  const file = files.value?.files?.[0]
  attachment.value = file ? `${file.name} · ${file.type} · ${file.size} B` : ''
}
function removeFile() {
  attachment.value = ''
  fileVersion.value++
}
</script>

<template>
  <section v-if="!compact" class="claim-section">
    <h3>{{ t('Reporting period', 'Période de déclaration') }}</h3>
    <div v-if="editable" class="claim-fields">
      <gcds-select :lang="locale" select-id="claim-start" name="claim-start" :label="t('Reporting period starts', 'Début de la période')" required validate-on="other" :value="start" @gcdsChange="start = $event.detail">
        <option v-for="option in months" :key="option.value" :value="option.value">{{ option.label }}</option>
      </gcds-select>
      <gcds-select :lang="locale" select-id="claim-end" name="claim-end" :label="t('Reporting period ends', 'Fin de la période')" required validate-on="other" :value="end" @gcdsChange="end = $event.detail">
        <option v-for="option in months" :key="option.value" :value="option.value">{{ option.label }}</option>
      </gcds-select>
      <gcds-select :lang="locale" select-id="claim-final" name="claim-final" :label="t('Is this the final claim?', 'S’agit-il de la demande finale?')" required validate-on="other" :value="finalClaim" @gcdsChange="finalClaim = $event.detail">
        <option value="no">{{ t('No', 'Non') }}</option><option value="yes">{{ t('Yes', 'Oui') }}</option>
      </gcds-select>
    </div>
    <p v-else>{{ t('Starts', 'Début') }}: {{ period && !snapshot ? periodDates.format(new Date(period.start)) : month(start) }}<br>{{ t('Ends', 'Fin') }}: {{ period && !snapshot ? periodDates.format(new Date(period.end)) : month(end) }}<br>{{ t('Final claim', 'Demande finale') }}: {{ finalClaim === 'yes' ? t('Yes', 'Oui') : t('No', 'Non') }}</p>
  </section>

  <section class="claim-section">
    <template v-if="!compact">
      <h3>{{ t('Eligible expenditures', 'Dépenses admissibles') }}{{ variant === 'blank' ? t(' (required)', ' (obligatoire)') : '' }}</h3>
      <p class="claim-small">{{ t('Captured budget', 'Budget enregistré') }}: {{ cad(budget) }} · {{ t('Already claimed', 'Déjà réclamé') }}: {{ cad(paid) }}<br>
        {{ t('Available before this claim', 'Disponible avant cette demande') }}: {{ cad(available) }} · {{ t('Baseline as of November 1, 2026', 'Au 1er novembre 2026') }}</p>
    </template>
    <template v-if="!revisionEdit">
      <p><strong>{{ rows.length ? t(`Claim items · ${rows.length} expenses`, `Postes de la demande · ${rows.length} dépenses`) : t('Eligible expenditures (CAD)', 'Dépenses admissibles (CAD)') }}</strong></p>
      <PortalColumnFilters v-if="rows.length" v-model="filters" :options="filterOptions" :lang="locale" />
      <gcds-table v-if="renderedRows.length" :lang="locale" :columns.prop="columns" :data.prop="renderedRows">
        <template v-for="(row, index) in renderedRows" :key="row.id">
          <div :slot="`cell-${index}-actions`" class="claim-row-actions">
            <gcds-button size="small" button-role="secondary" @gcdsClick="edit(row.id)">{{ editable ? t('Edit', 'Modifier') : t('View', 'Voir') }}<span class="claim-sr-only"> {{ t('expense', 'la dépense') }} {{ displayRecordId('expense', row.id) }}</span></gcds-button>
            <gcds-button v-if="editable && !revisionList" size="small" button-role="danger" @gcdsClick="remove(row.id)">{{ t('Remove', 'Retirer') }}<span class="claim-sr-only"> {{ t('expense', 'la dépense') }} {{ displayRecordId('expense', row.id) }}</span></gcds-button>
          </div>
        </template>
      </gcds-table>
      <p v-else-if="rows.length" class="claim-empty claim-small" role="status">{{ t('No expenses match your filters.', 'Aucune dépense ne correspond à vos filtres.') }}</p>
      <template v-else>
        <div class="claim-empty-columns" aria-hidden="true">
          <span v-for="column in columns" :key="column.field">{{ column.header }}</span>
        </div>
        <p class="claim-empty claim-small">{{ t('No expenses added yet.', 'Aucune dépense ajoutée.') }}</p>
      </template>
      <gcds-button v-if="editable && !revisionList" size="small" button-role="secondary" @gcdsClick="addExpense">{{ t('Add expense', 'Ajouter une dépense') }}</gcds-button>
      <div v-if="grouped" class="claim-small">
        <p><strong>{{ category }} / {{ t('Staff costs', 'Coûts de personnel') }}</strong><br>{{ t('Available before claim: CAD $30,000.00', 'Disponible avant la demande : 30 000,00 $ CA') }}</p>
        <p><strong>{{ category }} / {{ t('Materials and supplies', 'Matériel et fournitures') }}</strong><br>{{ t('Available before claim: CAD $10,000.00', 'Disponible avant la demande : 10 000,00 $ CA') }}</p>
      </div>
    </template>
    <div v-if="current" class="claim-expense-editor">
      <h4 id="claim-expense-editor" ref="editor" tabindex="-1">{{ editable ? t('Edit expense', 'Modifier la dépense') : t('Expense', 'Dépense') }} {{ displayRecordId('expense', current.id) }}<template v-if="revisionEdit"> · {{ current.id === 1 ? t('Workshop facilitators', 'Animation des ateliers') : t('Accessible handouts', 'Documents accessibles') }}</template></h4>
      <p v-if="revisionEdit" class="claim-prose">{{ current.id === 1 ? t('This expense was unchanged during review. Check the expense details before saving.', 'Cette dépense est demeurée inchangée pendant l’examen. Vérifiez les détails avant d’enregistrer.') : t('This expense was changed during review. Check the suggested amount and update the expense before saving.', 'Cette dépense a été modifiée pendant l’examen. Vérifiez le montant suggéré et mettez à jour la dépense avant d’enregistrer.') }}</p>
      <div v-if="editable" class="claim-fields">
        <gcds-select :lang="locale" select-id="expense-category" name="expense-category" :label="t('Category', 'Catégorie')" required validate-on="other" value="delivery">
          <option value="delivery">{{ category }}</option>
        </gcds-select>
        <gcds-select :lang="locale" select-id="expense-subcategory" name="expense-subcategory" :label="t('Subsection', 'Sous-section')" required validate-on="other" :value="String(current.subcategory)" @gcdsChange="current.subcategory = $event.detail === '1' ? 1 : 0">
          <option value="0">{{ t('Staff costs', 'Coûts de personnel') }}</option><option value="1">{{ t('Materials and supplies', 'Matériel et fournitures') }}</option>
        </gcds-select>
        <gcds-select v-if="final" :lang="locale" select-id="expense-line" name="expense-line" :label="t('Line item', 'Poste')" required validate-on="other" value="supplies"><option value="supplies">{{ supplies }}</option></gcds-select>
        <gcds-textarea class="claim-wide-field" :lang="locale" textarea-id="expense-description" name="expense-description" :label="t('Description', 'Description')" required :maxlength="2000" :rows="3" validate-on="other" :value.prop="current.description" :error-message="correction && current.id === 2 && !current.description ? t('Enter a description.', 'Entrez une description.') : ''" @gcdsInput="current.description = $event.detail" />
        <div v-if="revisionEdit && current.id === 2" class="claim-change claim-wide-field">
          <strong>{{ t('Amount changed during review', 'Montant modifié pendant l’examen') }}</strong>
          <p><del>{{ t('Originally submitted: $350.00', 'Montant soumis initialement : 350,00 $') }}</del><br>{{ t('Reviewer’s suggested amount: $325.00', 'Montant suggéré : 325,00 $') }}</p>
          <gcds-button size="small" button-role="secondary" @gcdsClick="current.amount = '325.00'">{{ t('Use suggestion', 'Utiliser la suggestion') }}</gcds-button>
        </div>
        <SurveyCurrencyInput :key="current.id" class="claim-amount" :locale="locale" field-id="expense-amount" :label="t('Amount (CAD)', 'Montant (CAD)')" required :value="current.amount" :error="correction && current.id === 3 && !invalidCurrencyInput(current.amount) && parseAmount(current.amount) === undefined ? t('Enter a valid amount.', 'Entrez un montant valide.') : ''" @change="current.amount = $event" />
      </div>
      <p v-else>{{ category }}<br>{{ current.description }}<br>{{ cad((parseAmount(current.amount) ?? 0) / 100) }}</p>
    </div>
    <p v-if="revisionList" class="claim-small"><strong>{{ variant === 'expense-two-saved' ? t('Revised claim total', 'Total révisé de la demande') : t('Total at reviewed amounts', 'Total selon les montants examinés') }}: {{ cad(total / 100) }}</strong></p>
    <p v-else-if="!revisionEdit" class="claim-small">{{ t('Claim total', 'Total de la demande') }}: {{ rows.length ? cad(total / 100) : t('Not available', 'Non disponible') }}<br>
      {{ rows.length ? t(`Remaining after this claim: ${cad(available - total / 100)}`, `Solde après cette demande : ${cad(available - total / 100)}`) : t('Add expenses to calculate a total.', 'Ajoutez des dépenses pour calculer un total.') }}
    </p>
  </section>
  <section v-if="!revisionList && (!revisionEdit || variant === 'edit-expense-two')" class="claim-section">
    <h3 v-if="!compact">{{ variant === 'submitted-thread' ? t('Attachments', 'Pièces jointes') : t('Supporting documents', 'Documents justificatifs') }}</h3>
    <gcds-file-uploader v-if="editable && !revisionEdit" :key="fileVersion" ref="files" :lang="locale" uploader-id="claim-attachment" name="claim-attachment" validate-on="other" :label="t('Supporting documents', 'Documents justificatifs')" :hint="t('Simulated attachment: only name, size and media type are saved.', 'Pièce jointe simulée : seuls le nom, la taille et le type de média sont enregistrés.')" @gcdsChange="chooseFile" />
    <p class="claim-small"><template v-if="revisionEdit">{{ t('Supporting receipt', 'Reçu justificatif') }}: </template>{{ attachment || t('No attachment metadata recorded.', 'Aucune métadonnée de pièce jointe enregistrée.') }}<br v-if="!revisionEdit"><template v-if="!revisionEdit">{{ t('Metadata only. File contents are never uploaded.', 'Métadonnées seulement. Le contenu des fichiers n’est jamais téléversé.') }}</template></p>
    <gcds-button v-if="editable && attachment && !revisionEdit" size="small" button-role="secondary" @gcdsClick="removeFile">{{ t('Remove attachment', 'Retirer la pièce jointe') }}</gcds-button>
  </section>
</template>

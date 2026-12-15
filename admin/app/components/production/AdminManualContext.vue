<script setup lang="ts">
import AdminRequestError from './AdminRequestError.vue'
import { formatMoney } from '@gcs-ssc-portal-portail/forms/money'
import { agencyBusinessPath, businessContext, contextRevision } from '~/domain/production'
import { agreementBudgetYear } from '~/domain/agreement-budget'
import type { ContextRevision } from '~/domain/production'
import type { AgencyFiscalYear } from '~/domain/agencyFiscalYears'
import type { FundingRecord } from '~/domain/agencyFunding'
import { productionCopy } from '~/locales/production'
import { fundingCopy } from '~/locales/funding'

const props = defineProps<{
  agencyId: string
  record: Readonly<FundingRecord>
  stream: Readonly<FundingRecord>
  current?: ContextRevision
  records: readonly FundingRecord[]
  fiscalYears: readonly AgencyFiscalYear[]
  reloadAgreement: () => Promise<boolean>
}>()
const emit = defineEmits<{ saved: [] }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const feedback = useTemplateRef<HTMLElement>('feedback')
const status = ref<'conflict' | 'contextReloaded' | 'contextSaved'>()
const draft = reactive({ opensAt: '', closesAt: '', agreementNumber: '' })
const budgetId = ref('')
const configuredBudgets = computed(() => props.records.filter(budget =>
  budget.kind === 'budget' && budget.parentId === props.record.id && props.fiscalYears.some(year => year.year === budget.fiscalYear)))
const selectedFiscalYear = computed(() => props.fiscalYears.find(year => year.year === configuredBudgets.value.find(item => item.id === budgetId.value)?.fiscalYear))
const existingYears = computed(() => props.current?.context.kind === 'agreement' ? props.current.context.financial : [])
const selectedYear = computed(() => {
  if (!selectedFiscalYear.value) return
  return agreementBudgetYear({
    records: props.records, budgetId: budgetId.value, periodStart: selectedFiscalYear.value.periodStart,
    balances: existingYears.value.find(year => year.fiscalYearId === budgetId.value)?.balance, asOf: new Date().toISOString(),
  })
})
const fields = ['opensAt', 'closesAt'] as const
watch(() => props.current?.revision, () => {
  draft.agreementNumber = props.current?.context.kind === 'agreement' ? props.current.context.agreementNumber ?? '' : ''
  draft.opensAt = props.current?.context.opensAt ?? ''
  draft.closesAt = props.current?.context.closesAt ?? ''
}, { immediate: true })

async function reload() {
  if (await run(props.reloadAgreement)) status.value = 'contextReloaded'
  await nextTick()
  feedback.value?.focus()
}

async function submit() {
  if (busy.value || status.value === 'conflict') return
  status.value = undefined
  const expectedRevision = props.current?.revision ?? 0
  const result = await run(async () => {
    const financial = selectedYear.value ? [
      ...existingYears.value.filter(year => year.fiscalYearId !== budgetId.value), selectedYear.value,
    ] : existingYears.value
    const context = businessContext.safeParse({
      kind: 'agreement', title: props.record.title, streamId: props.stream.id,
      opensAt: draft.opensAt.trim(), closesAt: draft.closesAt.trim(),
      agreementNumber: draft.agreementNumber.trim() || undefined,
      financial,
    })
    if (!context.success || budgetId.value && !selectedYear.value?.lines.length) {
      failure.value = 'invalid'
      return undefined
    }
    return adminRequest(
      `${agencyBusinessPath(props.agencyId)}/contexts/${encodeURIComponent(props.record.id)}`,
      contextRevision,
      { method: 'PUT', body: { expectedRevision, context: context.data } },
    )
  })
  if (result) {
    emit('saved')
    status.value = 'contextSaved'
  } else if (failure.value === 'conflict') status.value = 'conflict'
  await nextTick()
  feedback.value?.focus()
}
</script>

<template>
  <gcds-details :details-title="copy.configureContext" :lang="locale">
    <form class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="submit">
      <p>{{ funding.kinds.stream }} · {{ stream.title[locale] }}</p>
      <div v-if="failure || status" ref="feedback" tabindex="-1">
        <AdminRequestError :code="failure" />
        <gcds-button v-if="status === 'conflict'" type="button" button-role="secondary" :lang="locale" :disabled="busy"
          @gcdsClick="reload">{{ copy.reload }}</gcds-button>
        <p v-else-if="status" role="status">{{ copy[status] }}</p>
      </div>
      <gcds-input input-id="agreement-number" name="agreement-number"
        :label="locale === 'fr' ? 'Numéro d’entente' : 'Agreement number'" :value="draft.agreementNumber"
        :lang="locale" validate-on="other" :disabled="busy" @gcdsInput="draft.agreementNumber = adminInput($event)" />
      <gcds-input v-for="field in fields" :key="field" :input-id="`context-${field}`" :name="field"
        :label="copy[field]" required
        :hint="copy.dateHint"
        :value="draft[field]" :lang="locale" validate-on="other" :disabled="busy" @gcdsInput="draft[field] = adminInput($event)" />
      <gcds-select v-if="configuredBudgets.length" select-id="context-budget" name="context-budget" :label="copy.fiscalBudget"
        :value="budgetId" :lang="locale" validate-on="other" :disabled="busy" @gcdsChange="budgetId = adminInput($event)">
        <option value="">{{ copy.keepFiscalBudgets }}</option>
        <option v-for="budget in configuredBudgets" :key="budget.id" :value="budget.id">{{ budget.title[locale] }}</option>
      </gcds-select>
      <p v-if="selectedFiscalYear">{{ funding.fiscalYear }} · {{ selectedFiscalYear.label }}</p>
      <template v-if="selectedYear">
        <p v-if="selectedYear.lines.length">{{ funding.budgetTotal }} · {{ formatMoney(selectedYear.balance.agreementValue, locale, selectedYear.balance.currency) }}</p>
        <p v-else>{{ funding.noBudgetLines }}</p>
      </template>
      <div><gcds-button type="submit" :lang="locale" :disabled="busy || status === 'conflict'">{{ copy.saveContext }}</gcds-button></div>
    </form>
  </gcds-details>
</template>

<script setup lang="ts">
import { displayRecordId, readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { agencyBusinessPath, businessContext, productionRevision } from '~/domain/production'
import { agreementBudgetYear } from '~/domain/agreement-budget'
import type { ContextRevision } from '~/domain/production'
import type { FundingRecord } from '~/domain/agencyFunding'
import { productionCopy } from '~/locales/production'
import { fundingCopy } from '~/locales/funding'

const props = defineProps<{
  agencyId: string
  record: Readonly<FundingRecord>
  stream: Readonly<FundingRecord>
  current?: ContextRevision
  budgets: readonly FundingRecord[]
  loadFundingRecords: () => Promise<FundingRecord[]>
}>()
const emit = defineEmits<{ saved: [context: ContextRevision] }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const saved = ref(false)
const draft = reactive({ opensAt: '', closesAt: '', proponentIds: '', agreementNumber: '' })
const budgetId = ref('')
const periodStart = ref('')
function chooseBudget(event: Event) {
  budgetId.value = adminInput(event)
  periodStart.value = props.current?.context.kind === 'agreement'
    ? props.current.context.financial.find(year => year.fiscalYearId === budgetId.value)?.balance.periodStart ?? '' : ''
}
const fields = ['opensAt', 'closesAt', 'proponentIds'] as const
watch(() => props.current?.revision, () => {
  draft.agreementNumber = props.current?.context.kind === 'agreement' ? props.current.context.agreementNumber ?? '' : ''
  draft.opensAt = props.current?.context.opensAt ?? ''
  draft.closesAt = props.current?.context.closesAt ?? ''
  draft.proponentIds = props.current?.context.proponentIds.map(id => displayRecordId('proponent', id)).join(', ') ?? ''
}, { immediate: true })

async function submit() {
  saved.value = false
  const prior = props.current?.context
  const existingYears = prior?.kind === 'agreement' ? prior.financial : []
  const expectedRevision = props.current?.revision ?? 0
  const result = await run(async () => {
    const financial = budgetId.value ? [
      ...existingYears.filter(year => year.fiscalYearId !== budgetId.value),
      agreementBudgetYear({
        records: await props.loadFundingRecords(), budgetId: budgetId.value, periodStart: periodStart.value.trim(),
        prior: existingYears.find(year => year.fiscalYearId === budgetId.value), asOf: new Date().toISOString(),
      }),
    ] : existingYears
    const context = businessContext.safeParse({
      kind: props.record.kind, title: props.record.title, streamId: props.stream.id,
      opensAt: draft.opensAt.trim(), closesAt: draft.closesAt.trim(),
      proponentIds: draft.proponentIds.split(',').map(value => value.trim()).filter(Boolean).map(value => readRouteId('proponent', value)),
      agreementNumber: props.record.kind === 'agreement' ? draft.agreementNumber.trim() || undefined : undefined,
      financial: props.record.kind === 'agreement' ? financial : undefined,
      information: prior?.kind === 'opportunity' ? prior.information : undefined,
    })
    if (!context.success || budgetId.value && !financial.at(-1)?.balance.categories.length) {
      failure.value = 'invalid'
      return undefined
    }
    return adminRequest(
      `${agencyBusinessPath(props.agencyId)}/contexts/${encodeURIComponent(props.record.id)}`,
      z.object({ contextId: z.string(), revision: productionRevision, context: businessContext }),
      { method: 'PUT', body: { expectedRevision, context: context.data } },
    )
  })
  if (!result) return
  emit('saved', { ...result, connectionId: null })
  saved.value = true
}
</script>

<template>
  <gcds-details :details-title="copy.configureContext" :lang="locale">
    <form class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="submit">
      <p>{{ funding.kinds.stream }} · {{ stream.title[locale] }}</p>
      <AdminRequestError :code="failure" />
      <p v-if="saved" role="status">{{ copy.contextSaved }}</p>
      <gcds-input v-if="record.kind === 'agreement'" input-id="agreement-number" name="agreement-number"
        :label="locale === 'fr' ? 'Numéro d’entente' : 'Agreement number'" :value="draft.agreementNumber"
        :lang="locale" validate-on="other" :disabled="busy" @gcdsInput="draft.agreementNumber = adminInput($event)" />
      <gcds-input v-for="field in fields" :key="field" :input-id="`context-${field}`" :name="field"
        :label="copy[field]" :required="field !== 'proponentIds' || record.kind === 'agreement'"
        :hint="field === 'proponentIds' ? copy.proponentHint : copy.dateHint"
        :value="draft[field]" :lang="locale" validate-on="other" :disabled="busy" @gcdsInput="draft[field] = adminInput($event)" />
      <gcds-select v-if="budgets.length" select-id="context-budget" name="context-budget" :label="copy.fiscalBudget"
        :value="budgetId" :lang="locale" validate-on="other" :disabled="busy" @gcdsChange="chooseBudget">
        <option value="">{{ copy.keepFiscalBudgets }}</option>
        <option v-for="budget in budgets" :key="budget.id" :value="budget.id">{{ budget.title[locale] }}</option>
      </gcds-select>
      <gcds-input v-if="budgetId" input-id="context-fiscal-period" name="context-fiscal-period" :label="copy.fiscalPeriod"
        :hint="copy.fiscalPeriodHint" :value="periodStart" required :lang="locale" validate-on="other"
        :disabled="busy" @gcdsInput="periodStart = adminInput($event)" />
      <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.saveContext }}</gcds-button></div>
    </form>
  </gcds-details>
</template>

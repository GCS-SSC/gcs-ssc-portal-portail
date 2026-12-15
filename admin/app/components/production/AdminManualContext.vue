<script setup lang="ts">
import AdminRequestError from './AdminRequestError.vue'
import BudgetYearStatus from '../funding/BudgetYearStatus.vue'
import { formatMoney } from '@gcs-ssc-portal-portail/forms/money'
import { routeRecordId } from 'portal-portail-record-ids'
import { agencyBusinessPath, businessContext, contextRevision, invalidContextTime } from '~/domain/production'
import { agreementBudgetYear } from '~/domain/agreement-budget'
import type { ContextRevision } from '~/domain/production'
import type { FiscalYearSource } from '~/composables/useAgencyFiscalYears'
import type { FundingRecord } from '~/domain/agencyFunding'
import { productionCopy } from '~/locales/production'
import { fundingCopy } from '~/locales/funding'
import { listingCopy } from '~/locales/opportunityListing'

const props = defineProps<{
  agencyId: string
  record: Readonly<FundingRecord>
  stream: Readonly<FundingRecord>
  current?: ContextRevision
  records: readonly FundingRecord[]
  reloadAgreement: () => Promise<boolean>
  yearSource: FiscalYearSource
}>()
const emit = defineEmits<{ saved: [revision: ContextRevision] }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const feedback = useTemplateRef<HTMLElement>('feedback')
const status = ref<'conflict' | 'contextReloaded' | 'contextSaved'>()
const discardCopy = computed(() => listingCopy[locale.value])
const committed = shallowRef(props.current)

function contextDraft(current?: ContextRevision, budgetId = '') {
  const context = current?.context
  return {
    agreementNumber: context?.kind === 'agreement' ? context.agreementNumber ?? '' : '',
    opensAt: context?.opensAt ?? '', closesAt: context?.closesAt ?? '', budgetId,
  }
}

const baseline = shallowRef(contextDraft(props.current))
const draft = reactive({ ...baseline.value })
const budgetId = toRef(draft, 'budgetId')
const dirty = computed(() => draft.agreementNumber !== baseline.value.agreementNumber
  || draft.opensAt !== baseline.value.opensAt || draft.closesAt !== baseline.value.closesAt
  || draft.budgetId !== baseline.value.budgetId)
const { resolveDiscard } = useApplicationDiscard(dirty, busy, {
  sameDraft: (to, from) => to.agency === from.agency && to.record === from.record
    && (to.section ?? 'profile') === (from.section ?? 'profile'),
})
const attempted = ref(false)
const invalidTime = computed(() => attempted.value ? invalidContextTime(draft) : undefined)
const configuredBudgets = computed(() => props.records.filter(budget =>
  budget.kind === 'budget' && budget.parentId === props.record.id && props.yearSource.years?.some(year => year.year === budget.fiscalYear)))
const selectedFiscalYear = computed(() => props.yearSource.years?.find(year => year.year === configuredBudgets.value.find(item => item.id === budgetId.value)?.fiscalYear))
const existingYears = computed(() => committed.value?.context.kind === 'agreement' ? committed.value.context.financial : [])
const selectedYear = computed(() => {
  if (!selectedFiscalYear.value) return
  return agreementBudgetYear({
    records: props.records, budgetId: budgetId.value, periodStart: selectedFiscalYear.value.periodStart,
    balances: existingYears.value.find(year => year.fiscalYearId === budgetId.value)?.balance, asOf: new Date().toISOString(),
  })
})
const route = useRoute()
const emptyBudget = computed(() => selectedYear.value?.lines.length === 0)
const retriedYears = ref(false)
const budgetSetup = useTemplateRef<HTMLElement>('budgetSetup')

async function retryYears() {
  retriedYears.value = true
  await props.yearSource.load()
  await nextTick()
  budgetSetup.value?.focus()
}

const fields = ['opensAt', 'closesAt'] as const

function restore(current?: ContextRevision, selection = '') {
  committed.value = current
  baseline.value = contextDraft(current, selection)
  Object.assign(draft, baseline.value)
  attempted.value = false
}

watch(dirty, changed => {
  if (changed && status.value === 'contextSaved') status.value = undefined
})
watch(() => props.current?.revision, revision => {
  if (!dirty.value && !busy.value && revision !== committed.value?.revision) restore(props.current)
})

async function reload() {
  if (await run(props.reloadAgreement)) {
    if (props.current?.revision !== committed.value?.revision) restore(props.current)
    status.value = 'contextReloaded'
  }
  await nextTick()
  feedback.value?.focus()
}

async function submit() {
  if (busy.value || status.value === 'conflict' || emptyBudget.value) return
  status.value = undefined
  failure.value = undefined
  attempted.value = true
  if (invalidTime.value) {
    await nextTick()
    document.getElementById('context-input-' + invalidTime.value)?.focus()
    return
  }
  const expectedRevision = committed.value?.revision ?? 0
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
    restore(result, budgetId.value)
    emit('saved', result)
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
      <gcds-input v-for="field in fields" :key="field" :id="`context-input-${field}`" :input-id="`context-${field}`" :name="field"
        :label="copy[field]" :inert="busy" required
        :hint="copy.dateHint" :error-message="invalidTime === field ? copy.invalidWindow : ''"
        :value="draft[field]" :lang="locale" validate-on="other" :disabled="busy" @gcdsInput="draft[field] = adminInput($event)" />
      <template v-if="!yearSource.years">
        <BudgetYearStatus :failure="yearSource.failure" @retry="retryYears" />
        <p v-if="yearSource.failure === 'unavailable'">{{ funding.contextDatesOnly }}</p>
      </template>
      <gcds-select v-else-if="configuredBudgets.length" :autofocus="retriedYears" select-id="context-budget" name="context-budget" :label="copy.fiscalBudget"
        :value="budgetId" :lang="locale" validate-on="other" :disabled="busy" @gcdsChange="budgetId = adminInput($event)">
        <option value="">{{ copy.keepFiscalBudgets }}</option>
        <option v-for="budget in configuredBudgets" :key="budget.id" :value="budget.id">{{ budget.title[locale] }}</option>
      </gcds-select>
      <p v-else ref="budgetSetup" tabindex="-1">
        {{ funding.contextBudgetSetup }}
        <NuxtLink :to="{ query: { ...route.query, section: 'budget' } }">{{ funding.openBudget }}</NuxtLink>
      </p>
      <p v-if="selectedFiscalYear">{{ funding.fiscalYear }} · {{ selectedFiscalYear.label }}</p>
      <template v-if="selectedYear">
        <p v-if="selectedYear.lines.length">{{ funding.budgetTotal }} · {{ formatMoney(selectedYear.balance.agreementValue, locale, selectedYear.balance.currency) }}</p>
        <p v-else>
          {{ funding.noBudgetLines }}
          <NuxtLink :to="{ query: { ...route.query, section: 'budget', budget: routeRecordId('record', budgetId) } }">
            {{ funding.openBudget }}
          </NuxtLink>
        </p>
      </template>
      <div><gcds-button type="submit" :lang="locale" :disabled="busy || status === 'conflict' || emptyBudget">{{ copy.saveContext }}</gcds-button></div>
    </form>
  </gcds-details>
  <dialog ref="discardDialog" aria-labelledby="context-discard-title" @cancel.prevent="resolveDiscard(false)">
    <h2 id="context-discard-title">{{ discardCopy.warning }}</h2>
    <div class="dialog-actions">
      <gcds-button :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ discardCopy.stay }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="resolveDiscard(true)">{{ discardCopy.discard }}</gcds-button>
    </div>
  </dialog>
</template>

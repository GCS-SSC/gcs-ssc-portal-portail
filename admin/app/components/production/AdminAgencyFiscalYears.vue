<script setup lang="ts">
import { agencyFiscalYear, agencyFiscalYears } from '~/domain/agencyFiscalYears'
import { budgetReturnQuery } from '~/domain/budgetSetup'
import type { AgencyFiscalYear } from '~/domain/agencyFiscalYears'
import { productionCopy } from '~/locales/production'
import { fundingCopy } from '~/locales/funding'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; fundingLink: string; writable: boolean }>()
const { path, years, failure: loadFailure, load } = useAgencyFiscalYears(props.agencyId)
const { locale, localePath } = useLocale()
const router = useRouter()
const budgetReturn = computed(() => {
  const query = budgetReturnQuery(router.options.history.state, { agencyId: props.agencyId })
  if (props.writable && query) return { path: localePath('/funding'), query }
})
const copy = computed(() => fundingCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const label = ref('')
const start = ref('')
const date = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric', timeZone: 'UTC' }))
function fiscalRange(periodStart: string) {
  const first = new Date(periodStart + '-01T00:00:00Z')
  const last = new Date(first)
  last.setUTCMonth(last.getUTCMonth() + 11)
  return date.value.formatRange(first, last)
}
const production = computed(() => productionCopy[locale.value])
const columns = computed(() => [
  { field: 'label', header: copy.value.fiscalYear, rowHeader: true },
  { field: 'period', header: copy.value.fiscalPeriod },
])
const rows = computed(() => years.value?.map(year => ({ definition: year, label: year.label, period: fiscalRange(year.periodStart) })) ?? [])
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const addButton = useTemplateRef<HTMLElement>('addButton')
const selected = shallowRef<AgencyFiscalYear>()
const status = ref<'fiscalYearAdded' | 'fiscalYearRemoved'>()

async function open(year?: AgencyFiscalYear) {
  selected.value = year
  status.value = undefined
  failure.value = undefined
  label.value = ''
  start.value = ''
  await nextTick()
  dialog.value?.showModal()
  if (!year) dialog.value?.querySelector('gcds-input')?.shadowRoot?.querySelector('input')?.focus()
}

async function save() {
  const removing = selected.value
  const parsed = agencyFiscalYear.safeParse(removing ?? {
    label: label.value, year: Number(start.value.slice(0, 4)), periodStart: start.value,
  })
  if (!parsed.success) {
    failure.value = 'invalid'
    return
  }
  const result = await run(() => adminRequest(path, agencyFiscalYears, {
    method: removing ? 'DELETE' : 'POST', body: parsed.data,
  }))
  if (!result) return
  years.value = result
  status.value = removing ? 'fiscalYearRemoved' : 'fiscalYearAdded'
  dialog.value?.close()
  if (removing) addButton.value?.shadowRoot?.querySelector('button')?.focus()
}
</script>

<template>
  <div class="section-heading">
    <DemoPageHeading :title="copy.fiscalYears" />
    <gcds-button v-if="years && writable" ref="addButton" type="button" size="small" button-role="secondary"
      :lang="locale" @gcdsClick="open()">{{ copy.addFiscalYear }}</gcds-button>
  </div>
  <template v-if="loadFailure">
    <AdminRequestError :code="loadFailure" />
    <gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="load">{{ production.retry }}</gcds-button>
  </template>
  <p v-else-if="!years" role="status">{{ production.loading }}</p>
  <template v-else>
    <p v-if="status" role="status">{{ copy[status] }}</p>
    <WorkspaceTable :locale="locale" :caption="copy.fiscalYears" :columns="columns" :rows="rows"
      :row-key="row => row.definition.year" :actions-label="writable ? production.streamRecordActions : undefined">
      <template #actions="{ row }">
        <gcds-button type="button" size="small" button-role="danger" :lang="locale"
          :aria-label="`${production.remove} · ${row.label}`" @gcdsClick="open(row.definition)">{{ production.remove }}</gcds-button>
      </template>
    </WorkspaceTable>
  </template>
  <p v-if="budgetReturn"><NuxtLink :to="budgetReturn">{{ copy.backToBudget }}</NuxtLink></p>
  <p><NuxtLink :to="fundingLink">{{ copy.backFromFiscalYears }}</NuxtLink></p>
  <dialog v-if="writable" ref="dialog" aria-labelledby="fiscal-year-title" @cancel="busy && $event.preventDefault()">
    <h2 id="fiscal-year-title">{{ selected ? copy.removeFiscalYear : copy.addFiscalYear }}</h2>
    <form class="production-form" :inert="busy" :aria-busy="busy" @submit.prevent="save">
      <p v-if="failure === 'conflict'" role="alert">{{ selected ? copy.fiscalRemovalConflict : copy.fiscalYearConflict }}</p>
      <AdminRequestError v-else :code="failure" />
      <p v-if="selected">{{ selected.label }} · {{ fiscalRange(selected.periodStart) }}</p>
      <template v-else>
        <gcds-input input-id="fiscal-year-label" name="label" :label="copy.fiscalYearLabel" :value="label" :lang="locale"
          required maxlength="32" :disabled="busy" @gcdsInput="label = adminInput($event)" />
        <gcds-input input-id="fiscal-year-start" name="periodStart" :label="copy.fiscalYearStart" :value="start" :lang="locale"
          required maxlength="7" :disabled="busy" @gcdsInput="start = adminInput($event)" />
      </template>
      <div class="dialog-actions">
        <gcds-button v-if="!selected" type="submit" :disabled="busy" :lang="locale">{{ copy.addFiscalYear }}</gcds-button>
        <gcds-button type="button" button-role="secondary" :disabled="busy" :lang="locale" @gcdsClick="dialog?.close()">{{ copy.cancel }}</gcds-button>
        <gcds-button v-if="selected" type="submit" button-role="danger" :disabled="busy" :lang="locale">{{ production.remove }}</gcds-button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--gcds-spacing-200);
  margin-block-end: var(--gcds-spacing-200);
}
</style>

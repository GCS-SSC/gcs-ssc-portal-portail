<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import type { z } from 'zod'
import { agencyBusinessPath } from '~/domain/production'
import type { AgencyRecords, sharedOpportunity } from '~/domain/production'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import { opportunityPath } from '~/domain/opportunityNavigation'
import { activity, completion, reportDetail, reportLocation, reportPage, reportSelection } from '~/domain/opportunityReports'
import type { ExportKind, ReportDetail } from '~/domain/opportunityReports'
import { reportCopy } from '~/locales/opportunityReports'
import AdminApplicationEvidence from './AdminApplicationEvidence.vue'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{
  agencyId: string; opportunity: z.infer<typeof sharedOpportunity>; writable: boolean
  records: AgencyRecords; setup: ApplicationSetup; detail: boolean
}>()
const { locale, browserPath } = useLocale()
const { refreshProfile, unverifiedAgencies } = useAdminProduction()
const checkingAccess = ref(false)
const checkFailed = ref(false)
const copy = computed(() => reportCopy[locale.value])
const endpoint = computed(() => agencyBusinessPath(props.agencyId) + '/opportunities/' + encodeURIComponent(props.opportunity.id) + '/reports')
const totals = shallowRef<z.infer<typeof activity>>()
const route = useRoute()
const sectionPath = computed(() => {
  const target = props.detail ? 'overview' : 'submissions'
  return browserPath(opportunityPath(route.query, props.opportunity.id, target) + route.hash)
})
const selection = computed(() => reportSelection(route.query))
const page = computed(() => selection.value.page ?? 1)
const selected = computed(() => selection.value.submissionId)
const results = shallowRef<z.infer<typeof reportPage>>()
const pages = computed(() => [
  { label: 'previous', to: page.value > 1 ? reportLocation(route, { page: page.value - 1 }) : undefined },
  { label: 'next', to: results.value?.more ? reportLocation(route, { page: page.value + 1 }) : undefined },
] as const)
const record = shallowRef<ReportDetail>()
const busy = ref(true)
const failure = ref<ReturnType<typeof adminFailure>>()
const returnToList = computed(() => selected.value !== undefined && failure.value !== 'forbidden' && failure.value !== 'expired')
const downloading = ref(false)
const downloadFailed = ref(false)
const heading = useTemplateRef<HTMLHeadingElement>('heading')
const metrics = ['starts', 'inProgress', 'submitted'] as const
const otherMetrics = ['activations', 'withdrawn', 'cancelled'] as const
const number = computed(() => new Intl.NumberFormat(locale.value + '-CA'))
const downloads = ['answers', 'checks'] as const
const rate = computed(() => totals.value && completion(totals.value))
const entries = computed(() => record.value ? [record.value] : results.value?.entries ?? [])
let generation = 0
let returnRow: string | undefined

async function showFailure(code: ReturnType<typeof adminFailure>, current: number) {
  if (current !== generation) return
  failure.value = code
  busy.value = false
  if (code === 'forbidden') {
    try {
      await refreshProfile({ deniedAgencyId: props.agencyId })
    } catch (error) {
      if (current === generation && adminFailure(error) === 'expired') failure.value = 'expired'
    }
  }
}

async function checkAccess() {
  if (checkingAccess.value) return
  const current = generation
  checkingAccess.value = true
  checkFailed.value = false
  try {
    await refreshProfile()
  } catch (error) {
    if (current !== generation) return
    if (adminFailure(error) === 'expired') {
      totals.value = undefined
      failure.value = 'expired'
    } else checkFailed.value = true
  } finally {
    if (current === generation) checkingAccess.value = false
  }
  await nextTick()
  if (current === generation && document.activeElement === document.body) heading.value?.focus()
}

async function load(focus = true) {
  const current = ++generation
  failure.value = undefined
  checkFailed.value = checkingAccess.value = false
  downloadFailed.value = downloading.value = false
  busy.value = true
  totals.value = results.value = record.value = undefined
  if (focus) heading.value?.focus()
  try {
    if (!props.detail) {
      const data = await adminRequest(endpoint.value, activity)
      if (generation === current) totals.value = data
    } else if (!props.writable) failure.value = 'forbidden'
    else if (selected.value === '' || !selection.value.page) failure.value = 'missing'
    else if (selected.value) {
      const data = await adminRequest(endpoint.value + '/submissions/' + encodeURIComponent(selected.value), reportDetail)
      if (generation === current) record.value = data
    } else {
      const data = await adminRequest(endpoint.value + '/submissions?page=' + page.value, reportPage)
      if (generation === current) results.value = data
    }
  } catch (error) {
    await showFailure(adminFailure(error), current)
  } finally {
    if (generation === current) busy.value = false
  }
  if (current === generation && returnRow && results.value) {
    const opener = returnRow
    returnRow = undefined
    await nextTick()
    requestAnimationFrame(() => {
      if (current !== generation || document.activeElement !== heading.value) return
      document.getElementById('view-' + displayRecordId('submission', opener))?.focus()
    })
  }
}

async function download(kind: ExportKind) {
  const current = generation
  downloading.value = true
  downloadFailed.value = false
  try {
    const file = await $fetch(endpoint.value + '/export', { method: 'POST', body: { kind }, responseType: 'blob', retry: 0 })
    if (generation !== current || !(file instanceof Blob) || !file.type.startsWith('text/csv')) throw new Error()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'applications-' + kind + '.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  } catch (error) {
    if (generation !== current) return
    const code = adminFailure(error)
    if (code === 'unavailable') downloadFailed.value = true
    else {
      results.value = undefined
      heading.value?.focus()
      await showFailure(code, current)
    }
  } finally {
    if (generation === current) downloading.value = false
  }
}

onMounted(() => {
  watch(() => props.writable, writable => {
    if (props.detail && !writable && !failure.value) void load()
  })
  watch([endpoint, () => selection.value.page, selected, () => props.setup.revision],
    ([path, currentPage, receipt], [lastPath, lastPage, lastReceipt]) => {
      const returning = receipt === undefined && path === lastPath && currentPage === lastPage
      returnRow = returning ? lastReceipt : undefined
      void load(Boolean(lastPath))
    }, { immediate: true })
})
onBeforeUnmount(() => { generation++ })
</script>

<template>
  <section class="report">
    <div class="report-header">
      <div>
        <h2 ref="heading" tabindex="-1">{{ !detail ? copy.title : selected !== undefined ? copy.record : copy.list }}</h2>
        <p v-if="detail">{{ opportunity.context.title[locale] }} · {{ copy.scope }}</p>
        <p v-else>{{ copy.overviewScope }}</p>
      </div>
      <NuxtLink v-if="totals?.submitted && writable" v-slot="{ href, navigate }" :to="sectionPath" custom>
        <gcds-button type="link" :lang="locale" :href="href" @click="navigate">{{ copy.open }}</gcds-button>
      </NuxtLink>
      <gcds-button v-else-if="totals && writable" :lang="locale" disabled>{{ copy.open }}</gcds-button>
      <gcds-button v-else-if="totals && unverifiedAgencies.includes(agencyId)" :lang="locale" :disabled="checkingAccess"
        button-role="secondary" @gcdsClick="checkAccess">{{ copy.checkAccess }}</gcds-button>
    </div>
    <NuxtLink v-if="detail" v-slot="{ href, navigate }" :to="returnToList ? reportLocation(route, { page }) : sectionPath" custom>
      <gcds-button type="link" :lang="locale" :href="href" button-role="secondary" @click="navigate">
        {{ returnToList ? copy.back : copy.overview }}
      </gcds-button>
    </NuxtLink>
    <p v-if="busy" role="status">{{ copy.loading }}</p>
    <template v-else-if="failure === 'unavailable'">
      <p role="alert">{{ copy.unavailable }}</p>
      <gcds-button :lang="locale" @gcdsClick="load()">{{ copy.retry }}</gcds-button>
    </template>
    <AdminRequestError v-else-if="failure" :code="failure" />
    <template v-else-if="totals">
      <p v-if="checkFailed" role="alert">{{ copy.accessFailed }}</p>
      <dl class="metrics">
        <div v-for="key in metrics" :key="key">
          <dt>{{ copy[key] }}</dt>
          <dd>{{ number.format(totals[key]) }}</dd>
        </div>
        <div>
          <dt>{{ copy.completion }}</dt>
          <dd :class="{ empty: rate === undefined }">
            {{ rate === undefined ? copy.none : new Intl.NumberFormat(locale + '-CA', { style: 'percent', maximumFractionDigits: 1 }).format(rate) }}
          </dd>
        </div>
      </dl>
      <dl class="other-metrics">
        <div v-for="key in otherMetrics" :key="key">
          <dt>{{ copy[key] }}</dt>
          <dd>{{ number.format(totals[key]) }}</dd>
        </div>
      </dl>
      <p v-if="!totals.submitted">{{ copy.empty }}</p>
      <gcds-details :lang="locale" :details-title="copy.explain">
        <p>{{ copy.startNote }}</p>
        <p>{{ copy.submissionNote }}</p>
        <p>{{ copy.cancelNote }}</p>
        <p>{{ copy.completionNote }}</p>
      </gcds-details>
    </template>
    <template v-else>
      <template v-if="results">
        <p v-if="!entries.length">{{ page > 1 ? copy.emptyPage : copy.empty }}</p>
        <gcds-button v-for="kind in downloads" :key="kind" :lang="locale" button-role="secondary"
          :disabled="downloading || !entries.length" @gcdsClick="download(kind)">{{ copy[kind] }}</gcds-button>
        <p v-if="downloadFailed" role="alert">{{ copy.downloadError }}</p>
      </template>
      <article v-for="entry in entries" :key="entry.id">
        <h3>{{ records.organizations.find(org => org.id === entry.organizationId)?.name ?? displayRecordId('organization', entry.organizationId) }}</h3>
        <p>{{ displayRecordId('submission', entry.id) }} · {{ copy.revision }} {{ entry.revision }} · {{ copy[entry.state] }} {{ entry.status?.label[locale] }}</p>
        <p>{{ copy.version }} {{ entry.contextRevision }} ·
          <template v-if="entry.applicationRevision">{{ copy.applicationVersion }} {{ entry.applicationRevision }} · </template>
          {{ displayRecordId('publication', entry.publicationId) }} ·
          <time :datetime="entry.submittedAt">{{ new Date(entry.submittedAt).toLocaleString(locale + '-CA') }}</time></p>
        <NuxtLink v-if="!record" v-slot="{ href, navigate }" :to="reportLocation(route, { page, submissionId: entry.id })" custom>
          <gcds-button :id="'view-' + displayRecordId('submission', entry.id)" type="link" :lang="locale" :href="href" @click="navigate">
            {{ copy.view }} {{ displayRecordId('submission', entry.id) }}
          </gcds-button>
        </NuxtLink>
      </article>
      <AdminApplicationEvidence v-if="record" :record="record" />
      <template v-if="results && (page > 1 || results.more)">
        <p>{{ copy.page }} {{ page }}</p>
        <template v-for="item in pages" :key="item.label">
          <NuxtLink v-if="item.to" v-slot="{ href, navigate }" :to="item.to" custom>
            <gcds-button type="link" :lang="locale" :href="href" @click="navigate">{{ copy[item.label] }}</gcds-button>
          </NuxtLink>
          <gcds-button v-else :lang="locale" disabled>{{ copy[item.label] }}</gcds-button>
        </template>
      </template>
    </template>
  </section>
</template>

<style scoped>
.report { container-type: inline-size; overflow-wrap: anywhere; }
.report-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; }
.report-header h2 { margin: 0; }
.report-header p { margin: .25rem 0 0; color: var(--gcds-text-secondary); }
.metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin-block: 1.5rem 0; background: var(--gcds-bg-light); padding-block: 1.25rem; }
.metrics > div { display: flex; flex-direction: column; justify-content: space-between; gap: .375rem; padding-inline: 1.5rem; }
.metrics > div + div { border-inline-start: 1px solid #b8bfc5; }
.metrics dt { font-weight: 600; }
.metrics dd { font: var(--gcds-font-h2); color: var(--gcds-color-blue-800); }
.metrics dd.empty { font: var(--gcds-font-text); color: var(--gcds-text-secondary); }
.other-metrics { display: flex; flex-wrap: wrap; gap: 1rem 2.5rem; margin: 0 0 1rem; padding-block: 1.25rem; border-bottom: 1px solid #d5d9dd; }
.other-metrics > div { display: flex; align-items: baseline; gap: .75rem; }
.other-metrics dd { font-weight: 700; }
dd { margin: 0; font-variant-numeric: tabular-nums; }
.report > gcds-button, article gcds-button { margin: .5rem .5rem .5rem 0; }
@container (width < 50rem) {
  .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 1.5rem; }
  .metrics > div { padding-inline: 1rem; }
  .metrics > div:nth-child(odd) { border: none; }
}
@container (width < 32rem) {
  .report-header gcds-button { width: 100%; }
  .metrics { grid-template-columns: minmax(0, 1fr); gap: 0; padding: .25rem 1rem; }
  .metrics > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1rem; align-items: baseline; padding: .75rem 0; }
  .metrics > div + div { border: 0; border-top: 1px solid #d5d9dd; }
  .metrics dd { font-size: 1.5rem; white-space: nowrap; }
  .metrics dd.empty { white-space: normal; max-inline-size: 8rem; text-align: end; }
  .other-metrics { display: grid; gap: .5rem; }
  .other-metrics > div { justify-content: space-between; padding-inline: 1rem; }
}
</style>

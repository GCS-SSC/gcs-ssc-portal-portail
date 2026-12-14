<script setup lang="ts">
import { baseQuestionId } from '@gcs-ssc-portal-portail/forms'
import { displayRecordId } from 'portal-portail-record-ids'
import type { z } from 'zod'
import { agencyBusinessPath } from '~/domain/production'
import type { AgencyRecords, sharedOpportunity } from '~/domain/production'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import { activity, completion, reportDetail, reportPage } from '~/domain/opportunityReports'
import type { ExportKind, ReportDetail } from '~/domain/opportunityReports'
import { reportCopy } from '~/locales/opportunityReports'

const props = defineProps<{
  agencyId: string; opportunity: z.infer<typeof sharedOpportunity>; writable: boolean
  records: AgencyRecords; setup: ApplicationSetup; detail: boolean
}>()
const emit = defineEmits<{ navigate: [section: 'overview' | 'submissions'] }>()
const { locale } = useLocale()
const copy = computed(() => reportCopy[locale.value])
const endpoint = computed(() => agencyBusinessPath(props.agencyId) + '/opportunities/' + encodeURIComponent(props.opportunity.id) + '/reports')
const totals = shallowRef<z.infer<typeof activity>>()
const page = ref(1)
const selected = ref('')
const results = shallowRef<z.infer<typeof reportPage>>()
const record = shallowRef<ReportDetail>()
const busy = ref(true)
const failed = ref(false)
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

async function load(focus = true) {
  const current = ++generation
  failed.value = downloadFailed.value = downloading.value = false
  busy.value = true
  totals.value = results.value = record.value = undefined
  if (focus) heading.value?.focus()
  try {
    if (!props.detail) {
      const data = await adminRequest(endpoint.value, activity)
      if (generation === current) totals.value = data
    } else if (!props.writable) failed.value = true
    else if (selected.value) {
      const data = await adminRequest(endpoint.value + '/submissions/' + encodeURIComponent(selected.value), reportDetail)
      if (generation === current) record.value = data
    } else {
      const data = await adminRequest(endpoint.value + '/submissions?page=' + page.value, reportPage)
      if (generation === current) results.value = data
    }
  } catch {
    if (generation === current) failed.value = true
  } finally {
    if (generation === current) busy.value = false
  }
}

function show(id: string, number = page.value) {
  selected.value = id
  page.value = number
  return load()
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
  } catch {
    if (generation === current) downloadFailed.value = true
  } finally {
    if (generation === current) downloading.value = false
  }
}

onMounted(() => {
  watch([endpoint, () => props.detail, () => props.writable, () => props.setup.revision], () => {
    selected.value = ''
    page.value = 1
    void load(false)
  }, { immediate: true })
})
onBeforeUnmount(() => { generation++ })
</script>

<template>
  <section class="report">
    <div class="report-header">
      <div>
        <h2 ref="heading" tabindex="-1">{{ !detail ? copy.title : selected ? copy.record : copy.list }}</h2>
        <p v-if="detail">{{ opportunity.context.title[locale] }} · {{ copy.scope }}</p>
        <p v-else>{{ copy.overviewScope }}</p>
      </div>
      <gcds-button v-if="totals && writable" :lang="locale" :disabled="!totals.submitted"
        @gcdsClick="emit('navigate', 'submissions')">{{ copy.open }}</gcds-button>
    </div>
    <gcds-button v-if="detail" :lang="locale" button-role="secondary" @gcdsClick="selected ? show('') : emit('navigate', 'overview')">
      {{ selected ? copy.back : copy.overview }}
    </gcds-button>
    <p v-if="busy" role="status">{{ copy.loading }}</p>
    <template v-else-if="failed">
      <p role="alert">{{ copy.unavailable }}</p>
      <gcds-button :lang="locale" @gcdsClick="load()">{{ copy.retry }}</gcds-button>
    </template>
    <template v-else-if="totals">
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
        <p v-if="!entries.length">{{ copy.empty }}</p>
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
        <gcds-button v-if="!record" :lang="locale" @gcdsClick="show(entry.id)">{{ copy.view }} {{ displayRecordId('submission', entry.id) }}</gcds-button>
      </article>
      <template v-if="record">
        <dl v-if="record.applicationChecks">
          <template v-for="(value, key) in record.applicationChecks" :key="key">
            <dt>{{ copy[key] }}</dt><dd>{{ typeof value === 'boolean' ? value ? copy.yes : copy.no : value }}</dd>
          </template>
        </dl>
        <template v-for="item in record.items" :key="item.formId">
          <h4>{{ displayRecordId('form', item.formId) }} · {{ copy.revision }} {{ item.formRevision }}</h4>
          <dl>
            <template v-for="(answer, key) in item.answers" :key="key">
              <dt>{{ item.definition.questions.find(field => field.id === baseQuestionId(key))?.label[locale] }} · {{ key }}</dt>
              <dd>{{ answer }}</dd>
            </template>
          </dl>
        </template>
      </template>
      <template v-if="results && (page > 1 || results.more)">
        <p>{{ copy.page }} {{ page }}</p>
        <gcds-button :lang="locale" :disabled="page === 1" @gcdsClick="show('', page - 1)">{{ copy.previous }}</gcds-button>
        <gcds-button :lang="locale" :disabled="!results.more" @gcdsClick="show('', page + 1)">{{ copy.next }}</gcds-button>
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
.other-metrics dd, article dt { font-weight: 700; }
dd { margin: 0; font-variant-numeric: tabular-nums; }
article dd { margin-bottom: 1rem; white-space: pre-wrap; }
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

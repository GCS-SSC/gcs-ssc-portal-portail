<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import { useOpportunityClock } from '../../../../shared/useOpportunityClock'
import { applicationIntake, previewAvailable, resolveQuestionnaires } from '~/domain/applicationBuilder'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import type { ListingOpportunity } from '~/domain/opportunityListing'
import type { AgencyRecords } from '~/domain/production'
import { applicationBuilderCopy } from '~/locales/applicationBuilder'
import { applicationOverviewCopy } from '~/locales/applicationOverview'
import { applicationPreviewCopy } from '~/locales/applicationPreview'
import { opportunityOverview } from '~/locales/opportunityOverview'

const props = defineProps<{
  opportunity: ListingOpportunity
  setup: ApplicationSetup
  records: AgencyRecords
  writable: boolean
}>()
const emit = defineEmits<{ navigate: [section: 'application' | 'preview'] }>()
const route = useRoute()
const { locale } = useLocale()
const copy = computed(() => applicationOverviewCopy[locale.value])
const common = computed(() => opportunityOverview[locale.value])
const preview = computed(() => applicationPreviewCopy[locale.value])
const builder = computed(() => applicationBuilderCopy[locale.value])
const now = useOpportunityClock(() => props.records.publications.map(entry => entry.payload))
const resolved = computed(() => resolveQuestionnaires(props.setup.forms, props.records))
const canPreview = computed(() => previewAvailable(props.setup, resolved.value))
const criteria = computed(() => props.opportunity.context.information?.eligibility)
const changed = computed(() => props.setup.published && (props.setup.eligibility?.en !== criteria.value?.en
  || props.setup.eligibility?.fr !== criteria.value?.fr))
const state = computed(() => {
  if (!props.setup.revision) return copy.value.notStarted
  return props.setup.published ? common.value.published : copy.value.draft
})
const action = computed(() => {
  if (!props.writable) return copy.value.view
  if (!props.setup.revision) return copy.value.start
  return props.setup.published ? copy.value.manage : copy.value.resume
})
const message = computed(() => {
  const { setup, opportunity, records } = props
  if (!setup.revision) return props.writable ? copy.value.empty : copy.value.noForm
  if (!setup.published) return canPreview.value && setup.acknowledged && criteria.value ? copy.value.ready : copy.value.pending
  const { status } = applicationIntake(records, opportunity.id, setup.revision, now.value)
  if (status === 'unpublished') return copy.value.unpublished
  return status === 'accepting' ? builder.value.live : builder.value[status]
})
const dates = computed(() => [
  { label: common.value.created, value: props.setup.createdAt },
  { label: common.value.published, value: props.setup.publishedAt, name: props.setup.publishedByName },
  { label: common.value.edited, value: props.setup.updatedAt, name: props.setup.updatedByName },
])
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value + '-CA', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
}))
function questionnaire(index: number) {
  const count = resolved.value[index]?.definition.questions.length
  if (count === undefined) return copy.value.unavailable
  return copy.value.questionnaire + ' · ' + count + ' ' + (count === 1 ? copy.value.question : copy.value.questions)
}
</script>

<template>
  <section class="application-form">
    <div class="form-header">
      <div>
        <div class="form-title">
          <h2>{{ copy.title }}</h2>
          <span class="state" :class="{ published: setup.published }">{{ state }}</span>
        </div>
        <div class="availability">
          <span>{{ message }}</span>
          <NuxtLink v-if="setup.published" :to="{ query: { ...route.query, tab: 'audience' } }">{{ copy.audience }}</NuxtLink>
        </div>
      </div>
      <div class="production-actions">
        <gcds-button :lang="locale" @gcdsClick="emit('navigate', 'application')">{{ action }}</gcds-button>
        <gcds-button v-if="canPreview" :lang="locale" button-role="secondary" @gcdsClick="emit('navigate', 'preview')">
          {{ copy.preview }}
        </gcds-button>
      </div>
    </div>
    <p v-if="changed" role="alert">{{ copy.changed }}</p>
    <template v-if="setup.revision">
      <h3>{{ copy.steps }}</h3>
      <ol>
        <li>
          <div class="step"><strong>{{ preview.eligibility }}</strong>
            <span>{{ (setup.published ? setup.eligibility : criteria) ? copy.criteria : preview.missing }}</span>
          </div>
        </li>
        <li>
          <div class="step"><strong>{{ preview.checks }}</strong>
            <span>{{ setup.acknowledged ? copy.checks : copy.missingChecks }}</span>
          </div>
        </li>
        <li v-for="(pin, index) in setup.forms" :key="pin.formId">
          <div class="step">
            <strong>{{ resolved[index]?.definition.title[locale] ?? displayRecordId('form', pin.formId) }}</strong>
            <span>{{ questionnaire(index) }} · {{ common.revision }} {{ pin.revision }}</span>
          </div>
        </li>
      </ol>
      <p v-if="setup.workingDefinition"><strong>{{ copy.unfinished }}</strong> · {{ setup.workingDefinition.definition.title[locale] }}</p>
      <p v-else-if="!setup.forms.length">{{ copy.noForm }}</p>
      <gcds-details :lang="locale" :details-title="copy.details">
        <dl>
          <dt>{{ preview.applicationRevision }}</dt><dd>{{ setup.revision }}</dd>
          <template v-for="date in dates" :key="date.label">
            <template v-if="date.value">
              <dt>{{ date.label }}</dt>
              <dd><time :datetime="date.value">{{ dateFormat.format(new Date(date.value)) }} UTC</time><template v-if="date.name"> · {{ date.name }}</template></dd>
            </template>
          </template>
        </dl>
      </gcds-details>
    </template>
  </section>
</template>

<style scoped>
.application-form { container-type: inline-size; overflow-wrap: anywhere; }
.form-header, .form-title, .availability { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; }
.form-header { justify-content: space-between; gap: 1rem; }
.form-header > div:first-child { flex: 1 1 22rem; }
h2, ol, dd { margin: 0; }
.state { border-radius: .25rem; padding: .125rem .5rem; font: var(--gcds-font-text-small); font-weight: 600; background: var(--gcds-bg-light); }
.published { background: var(--gcds-color-green-50); color: var(--gcds-color-green-800); }
.availability { margin-top: .5rem; }
.availability a { display: inline-flex; align-items: center; min-height: 44px; }
h3 { margin-block: 1.5rem .5rem; font-size: 1.375rem; }
ol { padding-inline-start: 1.75rem; }
li { padding: .875rem 0 .875rem .25rem; border-top: 1px solid #d5d9dd; }
li::marker { font-weight: 700; }
.step, dl { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: .5rem 1.25rem; }
.step span { color: var(--gcds-text-secondary); }
dt { font-weight: 600; }
gcds-details { display: block; margin-top: 1rem; }
@container (width < 42rem) {
  .production-actions { display: grid; grid-template-columns: minmax(0, 1fr); width: 100%; }
  .step, dl { grid-template-columns: minmax(0, 1fr); row-gap: .25rem; }
  dd { margin-bottom: .75rem; }
}
</style>

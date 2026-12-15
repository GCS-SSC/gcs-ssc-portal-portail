<script setup lang="ts">
import { audienceForms } from '~/domain/opportunityWorkspace'
import { displayRecordId } from 'portal-portail-record-ids'
import type { z } from 'zod'
import { useOpportunityClock } from '../../../../shared/useOpportunityClock'
import { listingTasks } from '../../../../shared/opportunitySetup'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import type { OpportunitySection } from '~/domain/opportunityNavigation'
import { applicationDestination, applicationReady, audienceStatus, currentPublication, pausedRelease, reviewedPublication } from '~/domain/opportunityAudience'
import { agencyBusinessPath, currentPublications, publicationStatus } from '~/domain/production'
import type { AgencyRecords, OpportunityPublicationCommand, sharedOpportunity } from '~/domain/production'
import { audienceCopy } from '~/locales/opportunityAudience'
import { listingCopy } from '~/locales/opportunityListing'
import { productionCopy } from '~/locales/production'
import AdminPublicationRecipient from './AdminPublicationRecipient.vue'
import AdminPublicationDates from './AdminPublicationDates.vue'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{
  agencyId: string; opportunity: z.infer<typeof sharedOpportunity>; writable: boolean
  records: AgencyRecords; setup: ApplicationSetup; review: boolean; initialChoice?: string
}>()
const emit = defineEmits<{
  refresh: []
  navigate: [section: OpportunitySection, task?: string]
  review: [organizationId: string]
  published: [publicationId: string]
}>()
const { locale, t } = useLocale()
const copy = computed(() => audienceCopy[locale.value])
const listing = computed(() => listingCopy[locale.value])
const common = computed(() => productionCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const reviewedForms = computed(() => audienceForms(props.setup.forms, props.records))
const now = useOpportunityClock(() => props.records.publications.map(entry => entry.payload))
const scheduled = computed(() => props.opportunity.context.opensAt && props.opportunity.context.closesAt)
const identity = computed(() => props.agencyId + '/' + props.opportunity.id)
const choice = ref(props.initialChoice ?? '')
const attempt = shallowRef<OpportunityPublicationCommand>()
const feedback = useTemplateRef<HTMLElement>('feedback')
let generation = 0
onBeforeUnmount(() => { generation++ })
watch(() => props.records, () => {
  if (failure.value === 'conflict') failure.value = undefined
})
watch(identity, () => {
  generation++
  attempt.value = undefined
  choice.value = ''
  failure.value = undefined
})
const organizations = computed(() => new Map(props.records.organizations.map(item => [item.id, item])))
const rows = computed(() => currentPublications(props.records.publications, props.opportunity.id).map(entry => {
  const current = currentPublication(entry, props.opportunity, props.setup)
  const id = entry.payload.organizationId
  return {
    entry, id, current, status: audienceStatus(entry, now.value), action: current ? copy.value.review : listing.value.review,
    name: organizations.value.get(id)?.name ?? displayRecordId('organization', id),
  }
}))
const selected = computed(() => organizations.value.get(choice.value))
const recipient = computed(() => rows.value.find(row => row.id === choice.value))
const interrupted = computed(() => pausedRelease(recipient.value?.entry.payload, props.setup.revision))
const missing = computed(() => listingTasks(props.opportunity.context, true).filter(task => task.status !== 'complete'))
const ready = computed(() => applicationReady(props.opportunity, props.setup))
const command = computed(() => selected.value && reviewedPublication(props.opportunity, props.setup, selected.value.id, recipient.value?.entry))
function leave(section: 'listing' | 'overview') {
  choice.value = ''
  attempt.value = undefined
  failure.value = undefined
  emit('navigate', section, section === 'listing' ? 'review' : undefined)
}
const path = computed(() => agencyBusinessPath(props.agencyId) + '/publications')

async function submit(action: 'confirm' | 'check' | 'retry') {
  if (!props.writable || !props.review || busy.value) return
  const snapshot = command.value
  const previous = attempt.value
  if (action === 'confirm' ? !snapshot || previous || failure.value === 'conflict' : !previous) return
  const current = generation
  const endpoint = path.value
  const result = await run(async () => {
    if (action === 'check' && previous) return adminRequest(endpoint + '/' + previous.publicationId, publicationStatus)
    if (!previous && snapshot) {
      const publicationId = await allocateAdminRecordId(props.agencyId)
      if (current !== generation) return
      attempt.value = { ...snapshot, publicationId }
    }
    if (attempt.value) return adminRequest(endpoint, publicationStatus, { method: 'POST', body: attempt.value })
  })
  if (current !== generation) return
  if (result) {
    emit('published', result.publicationId)
    choice.value = ''
    attempt.value = undefined
    emit('navigate', 'overview')
    emit('refresh')
    return
  }
  if (action !== 'check' && failure.value !== 'unavailable' && failure.value !== 'publicationReviewRequired') attempt.value = undefined
  await nextTick()
  feedback.value?.focus()
}
</script>

<template>
  <section class="audience" :aria-busy="busy">
    <div class="audience-header">
      <h2>{{ review ? listing.review : copy.title }}</h2>
      <gcds-button v-if="!review && scheduled && writable && records.organizations.length" :lang="locale"
        @gcdsClick="emit('navigate', 'publish')">{{ copy.publish }}</gcds-button>
    </div>
    <template v-if="!scheduled">
      <p>{{ common.opportunitySchedule }}</p>
      <gcds-button v-if="writable && !review" :lang="locale" button-role="secondary"
        @gcdsClick="emit('navigate', 'listing', 'opensAt')">{{ copy.dates }}</gcds-button>
    </template>
    <p v-else-if="!records.organizations.length">{{ common.noOrganizations }}</p>
    <p v-else-if="!review && !rows.length">{{ copy.empty }}</p>
    <article v-for="row in review ? [] : rows" :key="row.id" :aria-label="row.name">
      <div class="organization">
        <div>
          <div class="name">
            <h3>{{ row.name }}</h3>
            <span class="state" :data-state="row.status">{{ copy[row.status] }}</span>
          </div>
          <p class="reference">{{ displayRecordId('organization', row.id) }}</p>
        </div>
        <gcds-button v-if="writable && scheduled"
          type="button" button-role="secondary" :lang="locale" :disabled="busy || !!attempt"
          :aria-label="row.action + ' · ' + row.name + ' · ' + displayRecordId('organization', row.id)"
          @gcdsClick="emit('review', row.id)">{{ row.action }}</gcds-button>
      </div>
      <p v-if="row.status === 'paused'">{{ copy.pausedHint }}</p>
      <p v-else-if="!row.current">{{ copy.changes }}</p>
      <AdminPublicationDates :opens-at="row.entry.payload.context.opensAt" :closes-at="row.entry.payload.context.closesAt"
        :published-at="row.entry.publishedAt" />
      <gcds-details :lang="locale" :details-title="copy.versions">
        <dl class="versions">
          <dt>{{ copy.listingRevision }}</dt><dd>{{ row.entry.payload.contextRevision }}</dd>
          <template v-if="row.entry.payload.applicationRevision">
            <dt>{{ copy.applicationRevision }}</dt><dd>{{ row.entry.payload.applicationRevision }}</dd>
          </template>
          <dt>{{ copy.questionnaires }}</dt>
          <dd>
            <ol v-for="bundle in row.entry.payload.bundles" :key="bundle.subject">
              <li v-for="form in bundle.forms" :key="form.formId">
                <span>{{ form.definition.title[locale] }}</span> · {{ listing.revision }} {{ form.revision }}
              </li>
            </ol>
          </dd>
        </dl>
      </gcds-details>
    </article>
    <template v-if="review">
      <AdminPublicationRecipient v-if="scheduled && writable && records.organizations.length" v-model="choice"
        :organizations="records.organizations" :disabled="busy || !!attempt" />
      <p v-if="recipient?.current">{{ copy.current }}</p>
      <p>{{ opportunity.context.title[locale] }} · {{ copy.listing }} · {{ listing.revision }} {{ opportunity.revision }}</p>
      <template v-if="missing.length">
        <p>{{ listing.blockers }}</p>
        <div class="production-actions">
          <gcds-button v-for="task in missing" :key="task.key" type="button" button-role="secondary" :lang="locale"
            @gcdsClick="emit('navigate', 'listing', task.key)">{{ listing[task.key] }}</gcds-button>
        </div>
      </template>
      <template v-if="interrupted || !ready">
        <p>{{ interrupted ? copy.interrupted : copy.release }}</p>
        <gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="emit('navigate', 'application')">{{ listing.application }}</gcds-button>
      </template>
      <template v-if="selected && command">
        <p>{{ common.portalOrganization }} · {{ selected.name }} · {{ displayRecordId('organization', selected.id) }}</p>
        <p>{{ listing.destination }} · <code>{{ applicationDestination(agencyId, opportunity.id, selected.id, locale) }}</code></p>
        <p>{{ common.application }} · {{ listing.revision }} {{ setup.revision }}</p>
        <ol>
          <li>{{ copy.eligibility }} · {{ setup.eligibility?.[locale] }}</li>
          <li>{{ copy.checks }}</li>
          <li v-for="pin in reviewedForms" :key="pin.formId">
            {{ pin.title?.[locale] }}
            {{ displayRecordId('form', pin.formId) }} · {{ listing.revision }} {{ pin.revision }}
          </li>
        </ol>
        <p>{{ copy.visible }}</p>
        <AdminPublicationDates v-if="opportunity.context.opensAt && opportunity.context.closesAt"
          :opens-at="opportunity.context.opensAt" :closes-at="opportunity.context.closesAt" />
      </template>
      <div ref="feedback" tabindex="-1" role="status">
        <AdminRequestError :code="failure" />
        <p v-if="failure === 'conflict'">{{ copy.stale }}</p>
        <p v-else-if="attempt && failure === 'publicationReviewRequired'">{{ displayRecordId('publication', attempt.publicationId) }}</p>
        <p v-else-if="attempt && !busy">{{ common.publicationUncertain }} · {{ displayRecordId('publication', attempt.publicationId) }}</p>
      </div>
      <div class="production-actions">
        <gcds-button v-if="failure === 'conflict'" type="button" :lang="locale" @gcdsClick="emit('refresh')">{{ common.reload }}</gcds-button>
        <template v-else-if="attempt && failure !== 'publicationReviewRequired'">
          <gcds-button type="button" :lang="locale" :disabled="busy" @gcdsClick="submit('check')">{{ common.checkPublication }}</gcds-button>
          <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="submit('retry')">{{ common.retryPublication }}</gcds-button>
        </template>
        <gcds-button v-else-if="writable && command && !attempt" type="button" :lang="locale" :disabled="busy" @gcdsClick="submit('confirm')">{{ copy.confirm }}</gcds-button>
        <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="leave('listing')">{{ listing.back }}</gcds-button>
        <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="leave('overview')">{{ t('cancel') }}</gcds-button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.audience { container-type: inline-size; overflow-wrap: anywhere; }
.audience-header, .organization, .name { display: flex; align-items: center; flex-wrap: wrap; gap: .75rem 1rem; }
.audience-header, .organization { justify-content: space-between; }
.audience-header h2, .name h3, .versions dd, .versions ol { margin: 0; }
article { border-top: 1px solid #d5d9dd; padding-block-start: 1.25rem; margin-top: 1rem; }
article + article { margin-top: 1.5rem; }
.organization > div { flex: 1 1 22rem; }
.name h3 { font-size: 1.375rem; }
.audience-header { margin-bottom: 1.25rem; }
.reference { margin: .25rem 0 0; color: var(--gcds-text-secondary); font: var(--gcds-font-text-small); }
.state { font: var(--gcds-font-text-small); font-weight: 600; border-radius: .25rem; padding: .125rem .5rem; background: var(--gcds-bg-light); }
.state[data-state="accepting"] { background: var(--gcds-color-green-50); color: var(--gcds-color-green-800); }
.state[data-state="scheduled"] { background: var(--gcds-color-blue-50); color: var(--gcds-color-blue-800); }
.state[data-state="paused"] { background: #fff1cb; color: #513701; }
.versions { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: .5rem 1rem; }
.versions dt { font-weight: 600; }
.versions ol { padding-inline-start: 1.5rem; }
@container (width < 40rem) {
  .versions { grid-template-columns: minmax(0, 1fr); gap: .25rem; }
  .versions dd { margin-block-end: .5rem; }
  .audience-header > gcds-button, .organization > gcds-button { width: 100%; }
}
</style>

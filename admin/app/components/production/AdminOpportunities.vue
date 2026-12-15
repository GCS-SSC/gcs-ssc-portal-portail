<script setup lang="ts">
import { previewKey, previewLanguage, readOpportunity } from '~/domain/opportunityWorkspace'
import { displayRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { fundingCatalogue, fundingFields } from '~/domain/agencyFunding'
import type { FundingCatalogueSnapshot } from '~/domain/agencyFunding'
import { agencyBusinessPath, agencyRecords, sharedOpportunities, sharedOpportunity } from '~/domain/production'
import type { AgencyRecords } from '~/domain/production'
import { applicationSetup } from '~/domain/applicationSetup'
import type { ApplicationSetup } from '~/domain/applicationSetup'
import { applicationPreviewOrigin, opportunityPath, opportunitySelection } from '~/domain/opportunityNavigation'
import { opportunitySummaryWrite, referenceUsed, summaryDirty } from '~/domain/opportunitySummary'
import type { OpportunitySection } from '~/domain/opportunityNavigation'
import { opportunityIdentity } from '../../../../shared/opportunitySetup'
import { fundingCopy } from '~/locales/funding'
import { productionCopy } from '~/locales/production'
import { listingCopy } from '~/locales/opportunityListing'
import { opportunityOverview } from '~/locales/opportunityOverview'
import AdminRequestError from './AdminRequestError.vue'
import AdminOpportunityOverview from './AdminOpportunityOverview.vue'
import AdminOpportunityListing from './AdminOpportunityListing.vue'
import AdminOpportunityApplication from './AdminOpportunityApplication.vue'
import AdminOpportunityAudience from './AdminOpportunityAudience.vue'
import AdminOpportunityReports from './AdminOpportunityReports.vue'

const props = defineProps<{ agencyId: string; writable: boolean }>()
const { locale, localePath, browserPath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const path = agencyBusinessPath(props.agencyId) + '/catalogue'
type Snapshot = {
  catalogue: FundingCatalogueSnapshot
  items: z.infer<typeof sharedOpportunities>
  details?: { records: AgencyRecords; setup: ApplicationSetup }
}
const snapshot = shallowRef<Snapshot>()
const catalogue = computed(() => snapshot.value?.catalogue)
const endpoint = agencyBusinessPath(props.agencyId) + '/opportunities'
const route = useRoute()
const router = useRouter()
const labels = computed(() => opportunityOverview[locale.value])
const selection = computed(() => opportunitySelection(route.query))
provide(previewKey, previewLanguage(() => locale.value, () => selection.value.id))
const section = computed(() => selection.value.section)
const destination = (id?: string, view?: OpportunitySection, task?: string) => browserPath(opportunityPath(route.query, id, view, task) + route.hash)
const items = computed(() => snapshot.value?.items ?? [])
const write = useAdminAction()
const trail = useFundingBreadcrumbs()
const saved = ref(false)
const reviewOrganization = ref('')
const confirmed = ref('')
function reviewAudience(organizationId: string) {
  reviewOrganization.value = organizationId
  return navigate('publish')
}
watch(() => selection.value.tab, tab => {
  saved.value = false
  if (tab !== 'audience') confirmed.value = ''
})
watch(section, view => {
  if (view !== 'publish') reviewOrganization.value = ''
  else confirmed.value = ''
})
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const session = ref(0)
function activeControl(event: Event) {
  return !write.busy.value && dialog.value?.open && event.currentTarget instanceof Element && dialog.value.contains(event.currentTarget)
}
const selected = shallowRef<z.infer<typeof sharedOpportunity>>()
const draft = reactive({ en: '', fr: '', streamIds: [] as string[], businessReference: '', supportEmail: '' })
const baseline = shallowRef<typeof draft>()
const dirty = computed(() => summaryDirty(draft, baseline.value))
const { resolveDiscard } = useApplicationDiscard(dirty, write.busy)
const discardCopy = computed(() => listingCopy[locale.value])
function closeSummary() {
  baseline.value = undefined
  dialog.value?.close()
}
watch(() => JSON.stringify(route.query), closeSummary)
const identityFields = ['businessReference', 'supportEmail'] as const
const identity = z.object(opportunityIdentity)
const duplicate = computed(() => referenceUsed(items.value, draft.businessReference, selected.value?.id))
const attempted = ref(false)
const streamSearch = ref('')
const streamError = useTemplateRef<HTMLElement>('streamError')
function updateField(event: Event, field: Exclude<keyof typeof draft, 'streamIds'> | 'stream-search') {
  if (!activeControl(event)) return
  if (field === 'stream-search') streamSearch.value = adminInput(event)
  else draft[field] = adminInput(event)
}
let allocatedId: string | undefined
const records = computed(() => catalogue.value?.records ?? [])
const byId = computed(() => new Map(records.value.map(item => [item.id, item])))
const streams = computed(() => records.value.filter(item => item.kind === 'stream'))
function streamLabel(id: string, language = locale.value) {
  const stream = byId.value.get(id)
  const program = byId.value.get(stream?.parentId ?? '')
  if (!stream) return ''
  return [stream.title[language], program?.title[language]].join(' · ')
}
const groups = computed(() => records.value.filter(item => item.kind === 'program').map(program => {
  const options = streams.value.filter(stream => stream.parentId === program.id
    && streamLabel(stream.id).toLowerCase().includes(streamSearch.value.trim().toLowerCase()))
    .map(stream => ({ id: 'stream-' + stream.id, value: stream.id, label: stream.title[locale.value] }))
  const ids = options.map(option => option.value)
  return { program, options, ids, checked: draft.streamIds.filter(id => ids.includes(id)) }
}).filter(group => group.options.length))
function selectStreams(event: Event, ids: string[]) {
  if (!activeControl(event) || !(event instanceof CustomEvent)) return
  const checked = z.array(z.string()).safeParse(event.detail)
  if (checked.success) draft.streamIds = [...draft.streamIds.filter(id => !ids.includes(id)), ...checked.data]
}
const opportunitiesById = computed(() => new Map(items.value.map(item => [item.id, item])))
const opportunities = computed(() => items.value.map(({ id, context }) => ({
  id, to: destination(id), agencyId: props.agencyId, reference: displayRecordId('opportunity', id),
  searchReference: context.businessReference,
  context: {
    ...context,
    streams: context.streams.map(stream => byId.value.has(stream.id)
      ? { id: stream.id, title: { en: streamLabel(stream.id, 'en'), fr: streamLabel(stream.id, 'fr') } }
      : stream),
  },
})))
const current = computed(() => opportunitiesById.value.get(selection.value.id ?? ''))
const details = computed(() => snapshot.value?.details)
const child = computed(() => current.value && details.value ? {
  ...props, opportunity: current.value, ...details.value,
} : undefined)
watchEffect(() => {
  if (!current.value) return
  const links = [{ label: t('opportunities'), to: destination() }]
  if (section.value !== 'overview') links.push({ label: current.value.context.title[locale.value], to: destination(current.value.id) })
  trail.value = { path: route.fullPath, workspace: false, items: links }
})
function navigate(view: OpportunitySection, task?: string) {
  if (!current.value) return
  if (section.value === 'listing' && selection.value.tab === 'audience' && view === 'listing' && !task) view = 'overview'
  if (route.query.returnTo === 'application' && section.value === 'listing' && (view === 'overview' || (view === 'listing' && !task))) view = 'application'
  if (route.query.returnTo === 'destination' && section.value === 'application' && view === 'listing' && !task) task = 'destination'
  return router.push(destination(current.value.id, view, task))
}
const loading = ref(false)
const failure = ref<ReturnType<typeof adminFailure>>()
const controls = useTemplateRef<HTMLElement>('controls')
function activeOverviewTab() {
  return controls.value?.querySelector<HTMLAnchorElement>('.funding-tabs a[aria-current="page"]')
}
let request = 0
let listingOpener: string | undefined
async function load() {
  const token = ++request
  const id = selection.value.id
  if (!failure.value) listingOpener = selection.value.task
  const active = document.activeElement
  const opener = active instanceof HTMLElement && controls.value?.contains(active) ? active : undefined
  loading.value = true
  failure.value = undefined
  try {
    await readOpportunity(id, adminRequest(path, fundingCatalogue), adminRequest(endpoint, sharedOpportunities), async key => {
      const [data, setup] = await Promise.all([
        adminRequest(agencyBusinessPath(props.agencyId) + '?' + new URLSearchParams({ context: key, browse: 'none' }), agencyRecords),
        adminRequest(endpoint + '/' + key + '/application', applicationSetup),
      ])
      return { records: data, setup }
    }, value => {
      if (token === request) snapshot.value = value
    })
  } catch (error) {
    if (token === request) failure.value = adminFailure(error)
  } finally {
    if (token === request) loading.value = false
  }
  await nextTick()
  if (token !== request || failure.value || document.activeElement !== document.body) return
  const target = section.value === 'overview' && listingOpener ? activeOverviewTab()
    : listingOpener ? document.getElementById('listing-task-' + listingOpener)
    : section.value === 'application' ? controls.value?.querySelector<HTMLElement>('h2') : opener
  const button = target?.shadowRoot?.querySelector('button')
  if (button) button.focus()
  else target?.focus()
}
onMounted(load)
onBeforeUnmount(() => { request++ })
watch(() => selection.value.id, async (id, previous) => {
  request++
  if (loading.value || failure.value) snapshot.value = undefined
  loading.value = false
  failure.value = undefined
  if (snapshot.value) snapshot.value = { ...snapshot.value, details: undefined }
  saved.value = false
  reviewOrganization.value = ''
  confirmed.value = ''
  if (id !== undefined || !catalogue.value) await load()
  if (id === undefined && previous && selection.value.id === undefined) {
    await nextTick()
    const result = document.querySelector<HTMLElement>('[data-result="' + displayRecordId('opportunity', previous) + '"] h3 a')
    if (result) result.focus()
    else document.getElementById('main-content')?.focus()
  }
})
watch([current, section], async ([item, view], [old, last]) => {
  if (!item || (old?.id === item.id && last === view)) return
  await nextTick()
  if (old?.id === item.id && view === 'overview') {
    const tab = activeOverviewTab()
    if (tab) return tab.focus()
  }
  if (old?.id === item.id && last === 'preview' && view === 'listing' && selection.value.task === 'preview') {
    const apply = document.getElementById('listing-apply')
    if (apply) return requestAnimationFrame(() => apply.shadowRoot?.querySelector('button')?.focus())
  }
  const heading = document.querySelector<HTMLElement>('gcds-heading[tag="h1"]')
  heading?.setAttribute('tabindex', '-1')
  heading?.focus()
})
const missingStreams = ref(false)
async function open(id?: string, field = 'en') {
  const item = id ? opportunitiesById.value.get(id) : undefined
  if (id && !item) return
  const assigned = item?.context.streams.map(stream => stream.id) ?? []
  const available = assigned.filter(stream => byId.value.get(stream)?.kind === 'stream')
  missingStreams.value = available.length !== assigned.length
  const opening = ++session.value
  selected.value = item
  allocatedId = undefined
  saved.value = false
  attempted.value = false
  streamSearch.value = ''
  write.failure.value = undefined
  baseline.value = {
    en: item?.context.title.en ?? '', fr: item?.context.title.fr ?? '', streamIds: available,
    businessReference: item?.context.businessReference ?? '', supportEmail: item?.context.supportEmail ?? '',
  }
  Object.assign(draft, baseline.value)
  await nextTick()
  if (opening !== session.value || selection.value.id !== id) return
  dialog.value?.showModal()
  requestAnimationFrame(() => {
    if (opening === session.value && dialog.value?.open) focusField(field)
  })
}
function focusField(name: string) {
  const id = name === 'stream-search' ? name : 'opportunity-' + name
  const selector = name === 'streams' ? 'gcds-checkboxes' : `gcds-input[input-id="${id}"]`
  dialog.value?.querySelector(selector)?.shadowRoot?.querySelector('input')?.focus()
}
const titles = ['en', 'fr'] as const
function invalidTitle(key: 'en' | 'fr') {
  return attempted.value && !fundingFields.shape.title.shape[key].safeParse(draft[key]).success
}
async function save() {
  if (!dialog.value?.open || !catalogue.value || !props.writable || write.busy.value) return
  attempted.value = true
  const title = fundingFields.shape.title.safeParse({ en: draft.en, fr: draft.fr })
  const contact = identity.safeParse(draft)
  if (!title.success || !draft.streamIds.length || !contact.success || duplicate.value) {
    await nextTick()
    const invalid = titles.find(invalidTitle)
    if (invalid) focusField(invalid)
    else if (!draft.streamIds.length) {
      if (groups.value.length) focusField('streams')
      else streamError.value?.focus()
    }
    else focusField(duplicate.value || !opportunityIdentity.businessReference.safeParse(draft.businessReference).success ? 'businessReference' : 'supportEmail')
    return
  }
  const item = selected.value
  const original = selection.value.id
  const summary = { title: title.data, ...contact.data, streamIds: [...draft.streamIds] }
  const result = await write.run(async () => {
    const id = item?.id ?? (allocatedId ??= await allocateAdminRecordId(props.agencyId))
    return adminRequest(endpoint, sharedOpportunity, { method: 'PUT', body: opportunitySummaryWrite(id, summary, item) })
  })
  if (!result) {
    await nextTick()
    dialog.value?.scrollTo(0, 0)
    const message = dialog.value?.querySelector<HTMLElement>('[role="alert"], gcds-error-message')
    message?.setAttribute('tabindex', '-1')
    message?.focus()
    return
  }
  if (original !== selection.value.id || !dialog.value?.open) return
  closeSummary()
  if (!original) await router.push(destination(result.id))
  else await load()
  saved.value = true
}
</script>

<template>
  <template v-if="selection.id !== undefined">
    <DemoPageHeading :title="current?.context.title[locale] ?? t('opportunities')" />
    <NuxtLink v-if="section === 'overview' || !current" :to="destination()">{{ labels.back }}</NuxtLink>
    <NuxtLink v-else-if="section === 'application' && route.query.returnTo === 'destination'" :to="destination(current.id, 'listing', 'destination')">
      {{ listingCopy[locale].destination }}
    </NuxtLink>
    <NuxtLink v-else-if="section === 'listing' && route.query.returnTo === 'application'" :to="destination(current.id, 'application')">{{ labels.applicationBack }}</NuxtLink>
    <NuxtLink v-else :to="destination(current.id)">{{ labels.overview }}</NuxtLink>
    <p v-if="!loading && !failure && !current" role="alert">{{ labels.unavailable }}</p>
  </template>
  <p v-if="loading" role="status">{{ copy.loading }}</p>
  <AdminRequestError :code="failure" />
  <gcds-button v-if="failure" :lang="locale" button-role="secondary" @gcdsClick="load">{{ funding.reloadCatalogue }}</gcds-button>
  <p v-if="saved" role="status">{{ copy.opportunitySaved }}</p>
  <p v-if="confirmed && section === 'overview'" role="status">{{ copy.publicationConfirmed }} · {{ displayRecordId('publication', confirmed) }}</p>
  <div v-if="child && !failure" v-show="!loading" ref="controls" :inert="loading" :aria-busy="loading" class="opportunity-controls">
    <AdminOpportunityOverview v-if="section === 'overview'" v-bind="child" :tab="selection.tab" :stream-label="streamLabel"
      @edit="open(child.opportunity.id, $event)" @navigate="navigate" @review="reviewAudience" />
    <AdminOpportunityListing v-if="section === 'listing'" v-bind="child" :task="selection.task" @refresh="load" @navigate="navigate" />
    <AdminOpportunityApplication v-if="section === 'application' || section === 'preview'" v-bind="child"
      :preview="section === 'preview'" :preview-origin="applicationPreviewOrigin(route.query)" @refresh="load" @navigate="navigate" />
    <AdminOpportunityAudience v-if="section === 'publish'" v-bind="child" review :initial-choice="reviewOrganization"
      @published="confirmed = $event" @refresh="load" @navigate="navigate" />
    <AdminOpportunityReports v-if="section === 'submissions'" v-bind="child" detail />
  </div>
  <template v-if="catalogue && !failure && selection.id === undefined">
    <FundingCatalogueList :items="opportunities" kind="opportunity" :locale="locale" :empty="copy.noOpportunities" :page-size="25">
      <template v-if="writable" #actions>
        <p v-if="!streams.length">{{ copy.createStreamFirst }}
          <NuxtLink :to="localePath('/funding?view=catalogue&agency=' + agencyId)">{{ copy.fundingCatalogueTitle }}</NuxtLink>
        </p>
        <gcds-button v-else type="button" :lang="locale" :disabled="loading" @gcdsClick="open()">{{ copy.addOpportunity }}</gcds-button>
      </template>
    </FundingCatalogueList>
  </template>
  <dialog v-if="writable" ref="dialog" aria-labelledby="opportunity-heading" @cancel.prevent="!write.busy.value && closeSummary()">
    <h2 id="opportunity-heading">{{ selected ? copy.editOpportunity : copy.addOpportunity }}</h2>
    <div :key="session" class="production-form" :aria-busy="write.busy.value">
      <p v-if="write.failure.value === 'conflict'" role="alert">{{ funding.reloadConflict }}</p>
      <AdminRequestError v-else :code="write.failure.value" />
      <gcds-button v-if="write.failure.value === 'conflict'" type="button" :lang="locale" button-role="secondary"
        @gcdsClick="closeSummary(); load()">{{ funding.reloadCatalogue }}</gcds-button>
      <form novalidate @submit.prevent.stop="save">
        <gcds-input v-for="key in titles" :key="key" :inert="write.busy.value" :name="key" :input-id="'opportunity-' + key" :lang="locale"
          :label="key === 'en' ? funding.english : funding.french" required maxlength="120" validate-on="other" :disabled="write.busy.value"
          :error-message="invalidTitle(key) ? funding.required : ''" :value="draft[key]" @gcdsInput="updateField($event, key)" />
      </form>
      <p>{{ copy.opportunityStreams }} · {{ copy.chooseStreams }}</p>
      <p v-if="missingStreams">{{ copy.reassignStreams }}</p>
      <form v-if="streams.length > 10" role="search" :aria-label="copy.searchProgramsAndStreams" novalidate @submit.prevent.stop>
        <gcds-input input-id="stream-search" name="stream-search" :label="copy.searchProgramsAndStreams"
          :lang="locale" validate-on="other" :value="streamSearch" :disabled="write.busy.value"
          @gcdsInput="updateField($event, 'stream-search')" />
      </form>
      <form novalidate @submit.prevent.stop="save">
        <gcds-error-message v-if="attempted && !draft.streamIds.length" ref="streamError" role="alert" tabindex="-1"
          message-id="opportunity-streams" :lang="locale">{{ copy.chooseStreams }}</gcds-error-message>
        <gcds-checkboxes v-for="group in groups" :key="group.program.id + streamSearch" :name="'streams-' + group.program.id"
          :lang="locale" :legend="group.program.title[locale]" :options="JSON.stringify(group.options)" :value.prop="group.checked"
          validate-on="other" :disabled="write.busy.value" :aria-invalid="attempted && !draft.streamIds.length"
          @gcdsChange="selectStreams($event, group.ids)" />
        <p v-if="!groups.length" role="status">{{ copy.noFundingMatches }}</p>
        <gcds-input v-for="key in identityFields" :key="key" :inert="write.busy.value" :input-id="'opportunity-' + key" :name="key"
          :type="key === 'supportEmail' ? 'email' : 'text'" :label="labels[key]" :lang="locale" required
          :hint="key === 'supportEmail' ? labels.emailHint : undefined" :value="draft[key]" validate-on="other"
          :disabled="write.busy.value" @gcdsInput="updateField($event, key)"
          :error-message="!attempted ? '' : key === 'businessReference' && duplicate ? labels.duplicate
            : opportunityIdentity[key].safeParse(draft[key]).success ? '' : key === 'supportEmail' ? labels.emailError : funding.required" />
        <div class="dialog-actions">
          <gcds-button type="submit" :disabled="write.busy.value" :lang="locale">{{ copy.saveOpportunity }}</gcds-button>
          <gcds-button type="button" button-role="secondary" :disabled="write.busy.value" :lang="locale" @gcdsClick="closeSummary">{{ t('cancel') }}</gcds-button>
        </div>
      </form>
    </div>
  </dialog>
  <dialog v-if="writable" ref="discardDialog" aria-labelledby="summary-warning" @cancel.prevent="resolveDiscard(false)">
    <h2 id="summary-warning">{{ discardCopy.warning }}</h2>
    <div class="dialog-actions">
      <gcds-button type="button" :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ discardCopy.stay }}</gcds-button>
      <gcds-button type="button" :lang="locale" button-role="danger" @gcdsClick="resolveDiscard(true)">{{ discardCopy.discard }}</gcds-button>
    </div>
  </dialog>
</template>

<style scoped>
form { display: grid; grid-template-columns: inherit; gap: inherit; }
.opportunity-controls { display: contents; }
gcds-checkboxes { display: block; max-block-size: 20rem; overflow: auto; padding: .25rem; }
</style>

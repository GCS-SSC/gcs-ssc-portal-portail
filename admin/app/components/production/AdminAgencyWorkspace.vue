<script setup lang="ts">
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import FundingResults from '~/components/funding/FundingResults.vue'
import AdminFormAuthoring from './AdminFormAuthoring.vue'
import AdminFundingFolders from './AdminFundingFolders.vue'
import AdminManualFunding from './AdminManualFunding.vue'
import AdminOrganizationLinks from './AdminOrganizationLinks.vue'
import AdminPublicationHistory from './AdminPublicationHistory.vue'
import AdminPublishForms from './AdminPublishForms.vue'
import AdminOtherForms from './AdminOtherForms.vue'
import AdminRequestError from './AdminRequestError.vue'
import { agencyBusinessPath, agencyRecords, productionId } from '~/domain/production'
import type { AgencyEntry, AgencyRecords, ContextRevision, FormRevision } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ agency: AgencyEntry; writable: boolean; section: 'funding' | 'organizations' | 'forms'; formView: 'library' | 'publish' | 'other' }>()
const { locale, localePath, t } = useLocale()
const route = useRoute()
const router = useRouter()
const copy = computed(() => productionCopy[locale.value])
const busy = ref(false)
const failure = ref<ReturnType<typeof adminFailure>>()
const search = ref('')
const applied = ref('')
const kind = ref('')
const page = ref(1)
let requestNumber = 0
const records = shallowRef<AgencyRecords>()
const recordKey = (item: ContextRevision) => JSON.stringify([item.contextId, item.connectionId])
const record = computed(() => {
  const selected = records.value?.selectedContext
  return selected && selected.contextId === selectedId.value
    && selected.connectionId === (selectedSource.value || null) ? selected : undefined
})
const links = computed(() => records.value?.links ?? [])
const publications = computed(() => records.value?.publications ?? [])
const formId = computed(() => productionId.safeParse(readRouteId('form', route.params.id)).data)
const form = computed(() => records.value?.forms.find(item => item.formId === formId.value))
const createFormAction = useAdminAction()
const selectedId = computed(() => readRouteId('context', route.query.context) || (
  props.section === 'funding' ? readRouteId('record', route.query.record) : undefined))
const selectedSource = computed(() => readRouteId('source', route.query.source))
const fundingGroup = computed(() => {
  const id = readRouteId('program', route.query.group)
  if (typeof id !== 'string' || !id) return undefined
  return id === '-' ? 'unassigned' : 'program-' + id
})
const programTitle = shallowRef<{ en: string; fr: string } | null>(null)
const streamId = computed(() => readRouteId('stream', route.query.stream))
const streamBrowse = computed(() => props.section === 'funding' && !!fundingGroup.value && typeof streamId.value === 'string' && !!streamId.value)
const streamReference = computed(() => typeof streamId.value === 'string' ? displayRecordId('stream', streamId.value) : '')
const streamMetadata = shallowRef<Pick<ContextRevision['context'], 'program' | 'streamTitle'>>()
const streamHeading = computed(() => streamMetadata.value?.streamTitle?.[locale.value] ?? copy.value.fundingStream + ' · ' + streamReference.value)
const countLabel = computed(() => locale.value === 'fr' ? 'Résultats sur cette page' : 'Results on this page')
const choosingContext = computed(() => !route.params.id && route.query.context === undefined &&
  (props.section === 'organizations' || props.section === 'forms' && props.formView === 'publish'))
const contextTaskPath = computed(() => props.section === 'organizations' ? '/organizations' : '/forms')
const workspaceHeading = useTemplateRef<HTMLHeadingElement>('workspaceHeading')
watch([() => props.formView, choosingContext, () => record.value && recordKey(record.value)], async () => {
  await nextTick()
  workspaceHeading.value?.focus()
})
watch([fundingGroup, streamId], () => {
  streamMetadata.value = undefined
  page.value = 1
  search.value = ''
  applied.value = ''
  kind.value = ''
})
watch(search, (_value, _previous, onCleanup) => {
  if (!streamBrowse.value && !choosingContext.value) return
  const timer = setTimeout(() => {
    if (search.value.trim() !== applied.value) applySearch()
  }, 250)
  onCleanup(() => clearTimeout(timer))
})
watch(fundingGroup, () => { programTitle.value = null })
watch([selectedId, selectedSource, fundingGroup, streamId, applied, kind, page], reload, { immediate: true })
onBeforeUnmount(() => { requestNumber += 1 })

function address(path: string, context?: ContextRevision, create = false, view?: 'publish') {
  const query = new URLSearchParams({ agency: props.agency.id })
  if (context) {
    query.set('context', context.contextId)
    if (context.connectionId) query.set('source', context.connectionId)
  }
  if (create) query.set('create', '1')
  if (view) query.set('view', view)
  if (path === '/funding') query.set('view', 'catalogue')
  return localePath(`${path}?${query}`)
}
function applySearch() {
  page.value = 1
  applied.value = search.value.trim()
}

function clearStreamFilters() {
  search.value = ''
  kind.value = ''
  applySearch()
}

function changeKind(event: Event) {
  page.value = 1
  kind.value = adminInput(event)
}

async function reload() {
  const request = ++requestNumber
  busy.value = true
  failure.value = undefined
  const query = new URLSearchParams({ q: applied.value, page: String(page.value) })
  if (kind.value) query.set('kind', kind.value)
  if (props.section === 'funding') {
    if (fundingGroup.value && typeof streamId.value === 'string' && streamId.value) {
      query.set('group', fundingGroup.value)
      query.set('stream', streamId.value)
    } else query.set('browse', 'none')
  }
  if (typeof selectedId.value === 'string' && selectedId.value) query.set('context', selectedId.value)
  if (typeof selectedSource.value === 'string' && selectedSource.value) query.set('source', selectedSource.value)
  try {
    const data = await adminRequest(agencyBusinessPath(props.agency.id) + '?' + query, agencyRecords)
    if (request === requestNumber) {
      records.value = data
      if (streamBrowse.value && data.contexts[0] && (!streamMetadata.value || (!applied.value && !kind.value && page.value === 1))) {
        streamMetadata.value = data.contexts[0].context
      }
    }
  } catch (error) {
    if (request === requestNumber) failure.value = adminFailure(error)
  } finally {
    if (request === requestNumber) busy.value = false
  }
}
async function createForm() {
  const selected = record.value
  const id = await createFormAction.run(() => allocateAdminRecordId(props.agency.id))
  if (id) await router.push(address(`/forms/${id}`, selected, true))
}
function formSaved(saved: FormRevision) {
  if (!records.value) return
  records.value = { ...records.value, forms: [...records.value.forms.filter(item => item.formId !== saved.formId), saved] }
}
function date(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'en' ? 'en-CA' : 'fr-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value))
}
</script>

<template>
  <p v-if="busy" role="status">{{ copy.loading }}</p>
  <AdminRequestError :code="failure" />
  <gcds-button v-if="failure" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="reload">{{ copy.reload }}</gcds-button>
  <template v-if="records">
    <template v-if="section === 'funding'">
      <section v-if="streamBrowse" :aria-label="streamHeading">
        <DemoPageHeading :title="streamHeading" />
        <dl class="stream-meta">
          <div><dt>{{ copy.fundingProgram }}</dt><dd>{{ streamMetadata?.program?.title[locale] ?? copy.unassignedProgram }}</dd></div>
          <div><dt>ID</dt><dd>{{ streamReference }}</dd></div>
        </dl>
        <CatalogueBrowse v-model="search" :locale="locale" search-id="context-search" :search-label="copy.searchFunding" inline-search
          :count-label="countLabel" :filter-label="copy.kind" :groups="[]" :result-count="busy || failure ? undefined : records.contexts.length"
          @submit="applySearch" @clear="search = ''; applySearch()">
          <template #sort>
            <gcds-select select-id="stream-context-kind" name="stream-context-kind" :label="copy.kind" :lang="locale"
              :value="kind" validate-on="other" @gcdsChange="changeKind">
              <option value="">{{ copy.allFundingTypes }}</option>
              <option value="agreement">{{ copy.agreement }}</option>
              <option value="opportunity">{{ copy.opportunity }}</option>
            </gcds-select>
          </template>
          <FundingResults catalogue :items="records.contexts" :item-key="recordKey" :page="page" :more="records.hasMoreContexts"
            :label="copy.fundingPages" :empty="applied || kind ? copy.noFundingMatches : copy.noContext" @page="page = $event">
            <template #default="{ item }">
              <CatalogueResult :title="item.context.title[locale]"
                :facts="[[copy.kind, copy[item.context.kind]], ['ID', displayRecordId('context', item.contextId)]]">
                <div class="result-actions">
                  <NuxtLink :to="address('/forms', item, false, 'publish')">{{ copy.streamPublishForms }}</NuxtLink>
                  <NuxtLink :to="address('/organizations', item)">{{ copy.openLinks }}</NuxtLink>
                </div>
                <gcds-details :lang="locale" :details-title="copy.recordDetails">
                  <dl class="production-meta">
                    <dt>{{ copy.revision }}</dt><dd>{{ item.revision }}</dd>
                    <dt>{{ copy.source }}</dt><dd>{{ item.connectionId ? copy.extension : copy.manual }} <span v-if="item.connectionId">· {{ displayRecordId('source', item.connectionId) }}</span></dd>
                    <dt>{{ copy.streamId }}</dt><dd>{{ displayRecordId('stream', item.context.streamId) }}</dd>
                    <dt>{{ copy.opensAt }}</dt><dd>{{ date(item.context.opensAt) }}</dd>
                    <dt>{{ copy.closesAt }}</dt><dd>{{ date(item.context.closesAt) }}</dd>
                    <dt v-if="item.context.proponentIds.length">{{ copy.proponentIds }}</dt>
                    <dd v-if="item.context.proponentIds.length">{{ item.context.proponentIds.map(id => displayRecordId('proponent', id)).join(', ') }}</dd>
                  </dl>
                </gcds-details>
              </CatalogueResult>
            </template>
          </FundingResults>
        </CatalogueBrowse>
      </section>
    </template>
    <template v-else-if="section === 'forms' && route.params.id">
      <AdminFormAuthoring v-if="formId && (form || writable && route.query.create === '1')"
        :key="JSON.stringify([formId, readRouteId('context', route.query.context), readRouteId('source', route.query.source)])" :initial="form"
        :form-id="formId" :agency-id="agency.id" :context="record" :writable="writable" @saved="formSaved" />
      <template v-else><DemoPageHeading :title="t('forms')" /><AdminRequestError code="missing" /></template>
    </template>
    <template v-else-if="section === 'organizations' && route.params.id">
      <AdminRequestError code="missing" />
      <NuxtLink :to="address('/organizations', record)">{{ t('organizations') }}</NuxtLink>
    </template>
    <template v-else>
      <template v-if="choosingContext">
        <h2 ref="workspaceHeading" tabindex="-1">{{ copy.selectContext }}</h2>
        <p v-if="section === 'forms'">{{ copy.publishStart }}</p>
        <CatalogueBrowse v-model="search" :locale="locale" search-id="context-search" :search-label="copy.searchFundingRecords"
          :count-label="countLabel" :filter-label="copy.kind" :groups="[]" :result-count="busy || failure ? undefined : records.contexts.length"
          @submit="applySearch" @clear="clearStreamFilters">
          <template #filters>
            <gcds-select select-id="context-kind" name="context-kind" :label="copy.kind" :lang="locale"
              :value="kind" validate-on="other" @gcdsChange="changeKind">
              <option value="">{{ copy.allFundingTypes }}</option>
              <option value="agreement">{{ copy.agreement }}</option>
              <option value="opportunity">{{ copy.opportunity }}</option>
            </gcds-select>
          </template>
          <FundingResults catalogue :items="records.contexts" :item-key="recordKey" :page="page" :more="records.hasMoreContexts"
            :label="copy.fundingPages" :empty="applied || kind ? copy.noFundingMatches : copy.noContext" @page="page = $event">
            <template #default="{ item }">
              <CatalogueResult :title="item.context.title[locale]" :to="address(contextTaskPath, item)"
                :description="copy[item.context.kind] + ' · ' + displayRecordId('context', item.contextId)" />
            </template>
          </FundingResults>
        </CatalogueBrowse>
        <p v-if="agency.source === 'manual'">{{ copy.contextSetupHint }} <NuxtLink :to="address('/funding')">{{ copy.fundingCatalogueTitle }}</NuxtLink></p>
      </template>
      <template v-else-if="section === 'organizations' || formView === 'publish'">
        <h2 v-if="record" ref="workspaceHeading" tabindex="-1">{{ record.context.title[locale] }}</h2>
        <AdminRequestError v-else-if="!busy && !failure" code="missing" />
        <p v-if="record">{{ copy[record.context.kind] }} · {{ displayRecordId('context', record.contextId) }}</p>
        <p><NuxtLink :to="section === 'forms' ? address('/forms', undefined, false, 'publish') : address('/organizations')">{{ copy.changeContext }}</NuxtLink></p>
        <template v-if="section === 'organizations' && record">
          <h3>{{ copy.linkedOrganizations }}</h3>
          <AdminOrganizationLinks :key="recordKey(record)" :record="record" :agency-id="agency.id" :links="links"
            :organizations="records.organizations" :writable="writable" @saved="reload" />
        </template>
        <template v-else-if="record">
          <gcds-button v-if="writable" type="button" button-role="secondary" :lang="locale" :disabled="createFormAction.busy.value"
            @gcdsClick="createForm">{{ copy.newForm }}</gcds-button>
          <AdminRequestError :code="createFormAction.failure.value" />
          <AdminPublishForms v-if="writable" :key="recordKey(record)"
            :agency-id="agency.id" :record="record" :forms="records.forms" :links="links" :organizations="records.organizations"
            :publications="publications" @published="reload" />
          <AdminPublicationHistory v-if="publications.length" :key="recordKey(record)" :agency-id="agency.id"
            :entries="publications" :organizations="records.organizations" :writable="writable" />
        </template>
      </template>
      <AdminOtherForms v-else-if="formView === 'other' && writable" :key="agency.id" :agency-id="agency.id" :forms="records.forms" />
      <template v-else>
        <div class="section-toolbar">
          <h2 ref="workspaceHeading" tabindex="-1">{{ copy.formLibrary }}</h2>
          <gcds-button v-if="writable" type="button" :disabled="createFormAction.busy.value"
            :lang="locale" @gcdsClick="createForm">{{ copy.newForm }}</gcds-button>
        </div>
        <AdminRequestError :code="createFormAction.failure.value" />
        <p v-if="!records.forms.length">{{ copy.noForms }}</p>
        <ul v-else class="agency-results">
          <li v-for="item in records.forms" :key="item.formId">
            <NuxtLink :to="address(`/forms/${item.formId}`, record)" :lang="locale">{{ item.definition.title[locale] }}</NuxtLink>
            <p class="result-meta">{{ copy.revision }} {{ item.revision }} · {{ displayRecordId('form', item.formId) }}</p>
          </li>
        </ul>
      </template>
    </template>
  </template>
  <AdminManualFunding v-if="section === 'funding' && agency.source === 'manual' && !fundingGroup" :agency="agency"
    :writable="writable" :contexts="record ? [record] : records ? [] : undefined" @saved="reload" />
  <section v-if="section === 'funding' && !streamBrowse && (fundingGroup || agency.source === 'extension')"
    aria-labelledby="funding-folder-heading">
    <h2 id="funding-folder-heading">{{ fundingGroup ? programTitle?.[locale] ?? copy.unassignedProgram : copy.fundingPrograms }}</h2>
    <template v-if="fundingGroup">
      <AdminFundingFolders :key="fundingGroup" :agency-id="agency.id" :group="fundingGroup" @program-title="programTitle = $event" />
    </template>
    <AdminFundingFolders v-else :agency-id="agency.id" />
  </section>
</template>

<style scoped>
.agency-results { list-style: none; margin: 0; padding: 0; }
.agency-results > li {
  border-block-start: 1px solid var(--gcds-border-default);
  padding-block: var(--gcds-spacing-250);
}
.result-meta { font: var(--gcds-font-text-small); color: var(--gcds-text-secondary); margin-block: var(--gcds-spacing-75) 0; }
.stream-meta { display: flex; flex-wrap: wrap; gap: .75rem 2rem; margin-block: 1rem; }
.stream-meta dt { font-weight: 700; }
.stream-meta dd { margin: 0; overflow-wrap: anywhere; }
.agency-results a { display: inline-flex; align-items: center; min-block-size: 44px; }
.result-actions,.section-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--gcds-spacing-100) var(--gcds-spacing-300); }
.section-toolbar { justify-content: space-between; margin-block: var(--gcds-spacing-300) var(--gcds-spacing-200); }
.section-toolbar h2 { margin: 0; }
</style>

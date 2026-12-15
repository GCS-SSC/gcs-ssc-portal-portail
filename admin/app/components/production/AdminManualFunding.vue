<script setup lang="ts">
import { displayRecordId, readRouteId } from 'portal-portail-record-ids'
import FundingEditor from '~/components/funding/FundingEditor.vue'
import AdminFundingFolders from './AdminFundingFolders.vue'
import AdminManualContext from './AdminManualContext.vue'
import AdminRequestError from './AdminRequestError.vue'
import { fundingCatalogue, fundingCatalogueBrowse, fundingCatalogueView } from '~/domain/agencyFunding'
import type { FundingCatalogueView, FundingRecord, SaveFunding } from '~/domain/agencyFunding'
import { agencyBusinessPath, currentPublications } from '~/domain/production'
import type { AgencyEntry, AgencyRecords, ContextRevision } from '~/domain/production'
import { fundingCopy } from '~/locales/funding'
import { productionCopy } from '~/locales/production'

const props = defineProps<{
  agency: AgencyEntry
  writable: boolean
  contexts?: ContextRevision[]
  reloadContext: () => Promise<boolean>
  publicationState?: Pick<AgencyRecords, 'publications'>
}>()
const emit = defineEmits<{ saved: [] }>()
const route = useRoute()
const { locale, localePath } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const path = computed(() => `${agencyBusinessPath(props.agency.id)}/catalogue`)
const agency = computed(() => ({ id: props.agency.id, name: props.agency.name[locale.value] }))
const { years: fiscalYears } = useAgencyFiscalYears(props.agency.id)
const catalogue = shallowRef<FundingCatalogueView>()
const configuredContextIds = shallowRef(new Set<string>())
const selectedRecord = computed(() => {
  const id = readRouteId('record', route.query.record)
  return typeof id === 'string' ? id : undefined
})
const loading = ref(false)
const loadFailure = ref<ReturnType<typeof adminFailure>>()
let loadNumber = 0
const write = useAdminAction()

async function readCatalogue(request: number) {
  const query = new URLSearchParams({ view: 'browse' })
  if (selectedRecord.value) query.set('record', selectedRecord.value)
  const data = await adminRequest(path.value + '?' + query, fundingCatalogueBrowse)
  if (request !== loadNumber) return false
  catalogue.value = data
  configuredContextIds.value = new Set(data.configuredContextIds)
  if (write.failure.value === 'conflict') write.failure.value = undefined
  return true
}

async function reloadAgreement() {
  if (!await readCatalogue(++loadNumber)) return false
  return props.reloadContext()
}

async function reload() {
  const request = ++loadNumber
  loading.value = true
  loadFailure.value = undefined
  try {
    await readCatalogue(request)
  } catch (error) {
    if (request === loadNumber) loadFailure.value = adminFailure(error)
  } finally {
    if (request === loadNumber) loading.value = false
  }
}

async function writeCatalogue(update: (records: FundingRecord[]) => Promise<FundingRecord[]> | FundingRecord[]) {
  if (!catalogue.value || loading.value || !props.writable) return false
  const expectedRevision = catalogue.value.revision
  const snapshot = await write.run(async () => {
    const { records } = await adminRequest(path.value, fundingCatalogue)
    return adminRequest(path.value, fundingCatalogue, {
      method: 'PUT', body: { expectedRevision, records: await update(records) },
    })
  })
  if (!snapshot) return false
  catalogue.value = fundingCatalogueView(snapshot, selectedRecord.value)
  return true
}

async function save(input: SaveFunding) {
  if (input.agencyId !== props.agency.id) return null
  let id = input.id
  const saved = await writeCatalogue(async records => {
    let parentId = input.parentId
    const addedCategories: FundingRecord[] = []
    if (input.budgetCategory) {
      const { budgetId, streamCategoryId } = input.budgetCategory
      const source = records.find(item => item.id === streamCategoryId && item.kind === 'streamCategory')
      if (source) {
        const existing = records.find(item => item.kind === 'category' && item.parentId === budgetId && item.streamCategoryId === source.id)
        parentId = existing?.id ?? await allocateAdminRecordId(props.agency.id)
        if (!existing) addedCategories.push({ id: parentId, kind: 'category', parentId: budgetId, streamCategoryId, title: source.title, amountCents: null })
      }
    }
    const record = { ...input.fields, id: id ?? await allocateAdminRecordId(props.agency.id), kind: input.kind, parentId }
    id = record.id
    return input.id === null ? [...records, ...addedCategories, record] : records.map(item => item.id === record.id ? record : item)
  })
  return saved ? id : null
}

function deleteRecord(id: string) {
  return writeCatalogue(records => records.filter(item => item.id !== id))
}

function contextFor(id: string) {
  return props.contexts?.find(item => item.contextId === id)
}
const profileColumns = computed(() => [
  { field: 'field', header: copy.value.agreementProfileField, rowHeader: true },
  { field: 'value', header: copy.value.agreementProfileValue },
])
function agreementProfile(item: Readonly<FundingRecord>, stream: Readonly<FundingRecord>) {
  const context = contextFor(item.id)?.context
  const fields = [
    { field: 'ID', value: displayRecordId('record', item.id) },
    { field: copy.value.fundingStream, value: stream.title[locale.value] },
    { field: copy.value.agencyType, value: copy.value[props.agency.source] },
  ]
  if (context?.kind === 'agreement') {
    if (context.agreementNumber) fields.push({ field: copy.value.agreementNumber, value: context.agreementNumber })
    fields.push(
      { field: copy.value.opensAt, value: context.opensAt },
      { field: copy.value.closesAt, value: context.closesAt },
    )
  }
  return fields
}
const formColumns = computed(() => [
  { field: 'id', header: 'ID', rowHeader: true },
  { field: 'name', header: copy.value.streamRecordName },
  { field: 'subject', header: copy.value.agreementFormSubject },
  { field: 'revision', header: copy.value.revision },
])
const publishedForms = computed(() => {
  const state = props.publicationState
  if (!state) return []
  const rows = new Map<string, { id: string; name: string; subject: string; revision: number }>()
  for (const publication of currentPublications(state.publications, selectedRecord.value ?? '')) {
    const { bundles } = publication.payload
    for (const { subject, forms } of bundles) {
      for (const form of forms) {
        rows.set(JSON.stringify([subject, form.formId, form.revision]), {
          id: displayRecordId('form', form.formId),
          name: form.definition.title[locale.value],
          subject: copy.value[subject],
          revision: form.revision,
        })
      }
    }
  }
  return [...rows.values()]
})
function publicationPath(contextId: string) {
  return localePath('/forms?' + new URLSearchParams({ agency: props.agency.id, context: contextId, view: 'publish' }))
}
onMounted(() => {
  watch(selectedRecord, reload, { immediate: true })
})
onBeforeUnmount(() => { loadNumber += 1 })
</script>

<template>
  <FundingEditor v-if="catalogue" v-show="!loadFailure" :active-agency="agency" :records="catalogue.records" :editable="writable && !loading" :loading="loading"
    :save="save" :delete-record="deleteRecord" :budgeted-category-ids="catalogue.budgetedCategoryIds" :fiscal-years="fiscalYears">
    <template #programs>
      <AdminFundingFolders :agency-id="agency.id" :revision="catalogue.revision" />
    </template>
    <template #stream-record-actions="{ record }">
      <div v-if="configuredContextIds.has(record.id)" class="production-actions">
        <NuxtLink :to="publicationPath(record.id)">{{ copy.streamPublishForms }}</NuxtLink>
      </div>
    </template>
    <template #agreement-profile="{ record, parent }">
      <template v-if="parent?.kind === 'stream'">
        <WorkspaceTable mode="plain" :locale="locale" :caption="copy.streamProfile"
          :columns="profileColumns" :rows="agreementProfile(record, parent)" />
        <AdminManualContext v-if="writable && contexts" :key="record.id" :agency-id="agency.id"
          :record="record" :stream="parent" :current="contextFor(record.id)"
          :records="catalogue.records" :fiscal-years="fiscalYears ?? []" :reload-agreement="reloadAgreement" @saved="emit('saved')" />
      </template>
    </template>
    <template #agreement-forms="{ record }">
      <p v-if="contextFor(record.id)"><NuxtLink :to="publicationPath(record.id)">{{ copy.streamPublishForms }}</NuxtLink></p>
      <p v-else>{{ copy.agreementFormsSetup }}</p>
      <p v-if="writable"><NuxtLink :to="localePath('/forms?agency=' + agency.id + '&view=other')">{{ copy.otherFormsWork }}</NuxtLink></p>
      <WorkspaceTable :locale="locale" :caption="copy.agreementPublishedForms" :columns="formColumns" :rows="publishedForms" />
    </template>
    <template #save-error>
      <p v-if="write.failure.value === 'conflict'" role="alert">{{ funding.reloadConflict }}</p>
      <AdminRequestError v-else :code="write.failure.value ?? 'unavailable'" />
    </template>
  </FundingEditor>
  <p v-else-if="loading" role="status">{{ copy.loading }}</p>
  <AdminRequestError :code="loadFailure" />
  <gcds-button v-if="loadFailure || write.failure.value === 'conflict'" button-role="secondary" :lang="locale"
    :disabled="loading || write.busy.value" @gcdsClick="reload">{{ funding.reloadCatalogue }}</gcds-button>
</template>

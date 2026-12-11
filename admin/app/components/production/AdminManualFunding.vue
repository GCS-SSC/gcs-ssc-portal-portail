<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import FundingEditor from '~/components/funding/FundingEditor.vue'
import AdminFundingFolders from './AdminFundingFolders.vue'
import AdminManualContext from './AdminManualContext.vue'
import AdminRequestError from './AdminRequestError.vue'
import { fundingCatalogue, fundingCatalogueBrowse, fundingCatalogueView } from '~/domain/agencyFunding'
import type { FundingCatalogueSnapshot, SaveFunding } from '~/domain/agencyFunding'
import { agencyBusinessPath } from '~/domain/production'
import type { AgencyEntry, ContextRevision } from '~/domain/production'
import { fundingCopy } from '~/locales/funding'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ agency: AgencyEntry; writable: boolean; contexts?: ContextRevision[] }>()
const emit = defineEmits<{ saved: [context: ContextRevision] }>()
const route = useRoute()
const { locale, localePath } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const path = computed(() => `${agencyBusinessPath(props.agency.id)}/catalogue`)
const agency = computed(() => ({ id: props.agency.id, name: props.agency.name[locale.value], source: props.agency.source }))
const catalogue = shallowRef<FundingCatalogueSnapshot>()
const configuredContextIds = shallowRef(new Set<string>())
const selectedRecord = computed(() => {
  const id = readRouteId('record', route.query.record)
  return typeof id === 'string' ? id : undefined
})
const loading = ref(false)
const loadFailure = ref<ReturnType<typeof adminFailure>>()
let loadNumber = 0
const write = useAdminAction()

async function reload() {
  const request = ++loadNumber
  loading.value = true
  loadFailure.value = undefined
  const query = new URLSearchParams({ view: 'browse' })
  if (selectedRecord.value) query.set('record', selectedRecord.value)
  try {
    const data = await adminRequest(path.value + '?' + query, fundingCatalogueBrowse)
    if (request !== loadNumber) return
    catalogue.value = data
    configuredContextIds.value = new Set(data.configuredContextIds)
    if (write.failure.value === 'conflict') write.failure.value = undefined
  } catch (error) {
    if (request === loadNumber) loadFailure.value = adminFailure(error)
  } finally {
    if (request === loadNumber) loading.value = false
  }
}

async function save(input: SaveFunding) {
  if (!catalogue.value || loading.value || input.agencyId !== props.agency.id || !props.writable) return null
  const revision = catalogue.value.revision
  const data = await write.run(async () => {
    const { records } = await adminRequest(path.value, fundingCatalogue)
    const id = input.id ?? await allocateAdminRecordId(props.agency.id)
    const record = { ...input.fields, id, kind: input.kind, parentId: input.parentId }
    const snapshot = await adminRequest(path.value, fundingCatalogue, {
      method: 'PUT',
      body: {
        expectedRevision: revision,
        records: input.id === null ? [...records, record] : records.map(item => item.id === id ? record : item),
      },
    })
    return { id, snapshot }
  })
  if (!data) return null
  catalogue.value = fundingCatalogueView(data.snapshot, selectedRecord.value)
  return data.id
}

async function loadFundingRecords() {
  return (await adminRequest(path.value, fundingCatalogue)).records
}
function contextFor(id: string) {
  return props.contexts?.find(item => item.contextId === id && item.connectionId === null)
}
function contextPath(section: 'forms' | 'organizations', contextId: string) {
  const query = new URLSearchParams({ agency: props.agency.id, context: contextId })
  if (section === 'forms') query.set('view', 'publish')
  return localePath(`/${section}?${query}`)
}
onMounted(() => watch(selectedRecord, reload, { immediate: true }))
onBeforeUnmount(() => { loadNumber += 1 })
</script>

<template>
  <FundingEditor v-if="catalogue" v-show="!loadFailure" :active-agency="agency" :records="catalogue.records" :editable="writable && !loading" :loading="loading"
    :save="save">
    <template #programs><AdminFundingFolders :agency-id="agency.id" :revision="catalogue.revision" /></template>
    <template #stream-record-actions="{ record }">
      <div v-if="configuredContextIds.has(record.id)" class="production-actions">
        <NuxtLink :to="contextPath('forms', record.id)">{{ copy.streamPublishForms }}</NuxtLink>
        <NuxtLink :to="contextPath('organizations', record.id)">{{ copy.openLinks }}</NuxtLink>
      </div>
    </template>
    <template #record="{ record, parent }">
      <template v-if="(record.kind === 'agreement' || record.kind === 'opportunity') && parent?.kind === 'stream'">
        <div v-if="contextFor(record.id)" class="production-actions">
          <p><NuxtLink :to="contextPath('organizations', record.id)">{{ copy.openLinks }}</NuxtLink></p>
          <p><NuxtLink :to="contextPath('forms', record.id)">{{ record.kind === 'agreement' ? copy.openAgreementSetup : copy.openForms }}</NuxtLink></p>
        </div>
        <AdminManualContext v-if="writable && contexts" :key="record.id" :agency-id="agency.id"
          :record="record" :stream="parent" :current="contextFor(record.id)"
          :budgets="catalogue.records.filter(item => item.kind === 'budget' && item.parentId === record.id)"
          :load-funding-records="loadFundingRecords" @saved="emit('saved', $event)" />
      </template>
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

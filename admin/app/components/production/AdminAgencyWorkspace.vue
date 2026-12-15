<script setup lang="ts">
import { readRouteId, displayRecordId } from 'portal-portail-record-ids'
import AdminFormAuthoring from './AdminFormAuthoring.vue'
import AdminManualFunding from './AdminManualFunding.vue'
import AdminPublicationHistory from './AdminPublicationHistory.vue'
import AdminPublishForms from './AdminPublishForms.vue'
import AdminOtherForms from './AdminOtherForms.vue'
import AdminRequestError from './AdminRequestError.vue'
import { opportunityPath } from '~/domain/opportunityNavigation'
import { agencyBusinessPath, agencyRecords, productionId } from '~/domain/production'
import type { AgencyEntry, AgencyRecords, ContextRevision, FormRevision } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ agency: AgencyEntry; writable: boolean; section: 'funding' | 'forms'; formView: 'publish' | 'other' }>()
const { locale, localePath, t } = useLocale()
const route = useRoute()
const router = useRouter()
const copy = computed(() => productionCopy[locale.value])
const busy = ref(false)
const failure = ref<ReturnType<typeof adminFailure>>()
let requestNumber = 0
const records = shallowRef<AgencyRecords>()
const recordKey = (item: ContextRevision) => item.contextId
const record = computed(() => {
  const selected = records.value?.selectedContext
  return selected && selected.contextId === selectedId.value ? selected : undefined
})
const publications = computed(() => records.value?.publications ?? [])
const formId = computed(() => productionId.safeParse(readRouteId('form', route.params.id)).data)
const form = computed(() => records.value?.forms.find(item => item.formId === formId.value))
const createFormAction = useAdminAction()
const selectedId = computed(() => readRouteId('context', route.query.context) || (
  props.section === 'funding' ? readRouteId('record', route.query.record) : undefined))
const workspaceHeading = useTemplateRef<HTMLHeadingElement>('workspaceHeading')
watch(record, async () => {
  await nextTick()
  workspaceHeading.value?.focus()
})
watch(selectedId, reload, { immediate: true })
onBeforeUnmount(() => { requestNumber += 1 })

async function loadRecords() {
  const request = ++requestNumber
  busy.value = true
  failure.value = undefined
  const query = new URLSearchParams({ browse: 'none' })
  if (typeof selectedId.value === 'string' && selectedId.value) query.set('context', selectedId.value)
  try {
    const data = await adminRequest(agencyBusinessPath(props.agency.id) + '?' + query, agencyRecords)
    if (request !== requestNumber) return false
    records.value = data
    return true
  } catch (error) {
    if (request !== requestNumber) return false
    throw error
  } finally {
    if (request === requestNumber) busy.value = false
  }
}
async function reload() {
  try {
    await loadRecords()
  } catch (error) {
    failure.value = adminFailure(error)
  }
}
async function createForm() {
  const selected = record.value
  const id = await createFormAction.run(() => allocateAdminRecordId(props.agency.id))
  if (!id) return
  const query = new URLSearchParams({ agency: props.agency.id, create: '1' })
  if (selected) query.set('context', selected.contextId)
  if (props.formView === 'other') query.set('view', 'other')
  await router.push(localePath('/forms/' + id + '?' + query))
}
async function contextSaved(saved: ContextRevision) {
  if (!records.value || saved.contextId !== selectedId.value) return
  records.value = { ...records.value, selectedContext: saved }
  await reload()
}
function formSaved(saved: FormRevision) {
  if (!records.value) return
  records.value = { ...records.value, forms: [...records.value.forms.filter(item => item.formId !== saved.formId), saved] }
}
</script>

<template>
  <p v-if="busy" role="status">{{ copy.loading }}</p>
  <AdminRequestError :code="failure" />
  <gcds-button v-if="failure" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="reload">{{ copy.reload }}</gcds-button>
  <template v-if="records">
    <template v-if="section === 'forms' && route.params.id">
      <AdminFormAuthoring v-if="formId && (form || writable && route.query.create === '1')"
        :key="JSON.stringify([formId, readRouteId('context', route.query.context)])" :initial="form"
        :form-id="formId" :agency-id="agency.id" :context="record" :writable="writable" @saved="formSaved" />
      <template v-else><DemoPageHeading :title="t('forms')" /><AdminRequestError code="missing" /></template>
    </template>
    <template v-else-if="section !== 'funding'">
      <template v-if="formView === 'publish'">
        <h2 v-if="record" ref="workspaceHeading" tabindex="-1">{{ record.context.title[locale] }}</h2>
        <AdminRequestError v-else-if="!busy && !failure" code="missing" />
        <p v-if="record">{{ copy[record.context.kind] }} · {{ displayRecordId('context', record.contextId) }}</p>
        <p v-if="record?.context.kind === 'agreement'">
          <NuxtLink :to="localePath('/funding?agency=' + agency.id + '&record=' + record.contextId + '&section=forms')">{{ copy.backToAgreementForms }}</NuxtLink>
        </p>
        <p v-if="record?.context.kind === 'opportunity'">
          <NuxtLink :to="localePath(opportunityPath({ agency: agency.id }, record.contextId, 'publish'))">
            {{ copy.publish }} · {{ record.context.title[locale] }}
          </NuxtLink>
        </p>
        <template v-else-if="record">
          <gcds-button v-if="writable" type="button" button-role="secondary" :lang="locale" :disabled="createFormAction.busy.value"
            @gcdsClick="createForm">{{ copy.newForm }}</gcds-button>
          <AdminRequestError :code="createFormAction.failure.value" />
          <AdminPublishForms v-if="writable" :key="recordKey(record)"
            :agency-id="agency.id" :record="record" :forms="records.forms" :organizations="records.organizations"
            :publications="publications" :ready="!busy && !failure" @refresh="reload" />
          <AdminPublicationHistory v-if="publications.length" :key="recordKey(record)"
            :entries="publications" :organizations="records.organizations" />
        </template>
      </template>
      <template v-else-if="writable">
        <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="createFormAction.busy.value"
          @gcdsClick="createForm">{{ copy.newForm }}</gcds-button>
        <AdminRequestError :code="createFormAction.failure.value" />
        <AdminOtherForms :key="agency.id" :agency-id="agency.id" :forms="records.forms" />
      </template>
      <AdminRequestError v-else code="forbidden" />
    </template>
  </template>
  <AdminManualFunding v-if="section === 'funding'" :agency="agency"
    :writable="writable" :contexts="record ? [record] : records ? [] : undefined" :publication-state="records"
    :reload-context="loadRecords" @saved="contextSaved" />
</template>

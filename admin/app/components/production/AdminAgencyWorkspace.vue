<script setup lang="ts">
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminFormAuthoring from './AdminFormAuthoring.vue'
import AdminManualFunding from './AdminManualFunding.vue'
import AdminOrganizationLinks from './AdminOrganizationLinks.vue'
import AdminPublicationHistory from './AdminPublicationHistory.vue'
import AdminPublishForms from './AdminPublishForms.vue'
import AdminRequestError from './AdminRequestError.vue'
import { agencyBusinessPath, agencyRecords, productionId } from '~/domain/production'
import type { AgencyEntry, AgencyRecords, ContextRevision, FormRevision } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ agency: AgencyEntry; root: boolean; section: 'funding' | 'organizations' | 'forms' }>()
const { locale, localePath, t } = useLocale()
const route = useRoute()
const router = useRouter()
const copy = computed(() => productionCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const records = shallowRef<AgencyRecords>()
const writable = computed(() => props.root || props.agency.role === 'editor' || props.agency.role === 'administrator')
const recordKey = (item: ContextRevision) => JSON.stringify([item.contextId, item.connectionId])
const record = computed(() => records.value?.contexts.find(item => item.contextId === readRouteId('context', route.query.context)
  && item.connectionId === (typeof route.query.source === 'string' ? readRouteId('source', route.query.source) : null)))
const links = computed(() => records.value?.links.filter(item => item.contextId === record.value?.contextId
  && item.connectionId === record.value?.connectionId) ?? [])
const publications = computed(() => records.value?.publications.filter(item => item.payload.link.contextId === record.value?.contextId
  && item.payload.link.connectionId === record.value?.connectionId) ?? [])
const formId = computed(() => productionId.safeParse(readRouteId('form', route.params.id)).data)
const form = computed(() => records.value?.forms.find(item => item.formId === formId.value))
const newFormId = ref('')
onMounted(() => { newFormId.value = crypto.randomUUID(); void reload() })

function address(path: string, context?: ContextRevision, create = false) {
  const query = new URLSearchParams({ agency: props.agency.id })
  if (context) {
    query.set('context', context.contextId)
    if (context.connectionId) query.set('source', context.connectionId)
  }
  if (create) query.set('create', '1')
  return localePath(`${path}?${query}`)
}
function selectRecord(event: Event) {
  const selected = records.value?.contexts.find(item => recordKey(item) === adminInput(event))
  void router.push(address(`/${props.section}`, selected))
}
async function reload() {
  const data = await run(() => adminRequest(agencyBusinessPath(props.agency.id), agencyRecords))
  if (data) records.value = data
}
function contextSaved(saved: ContextRevision) {
  if (!records.value) return
  records.value = { ...records.value, contexts: [...records.value.contexts.filter(item => recordKey(item) !== recordKey(saved)), saved] }
}
function formSaved(saved: FormRevision) {
  if (!records.value) return
  records.value = { ...records.value, forms: [...records.value.forms.filter(item => item.formId !== saved.formId), saved] }
  newFormId.value = crypto.randomUUID()
}
function date(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'en' ? 'en-CA' : 'fr-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value))
}
</script>

<template>
  <p><strong>{{ agency.name[locale] }}</strong> · {{ copy[agency.source] }}<span v-if="agency.role"> · {{ copy[agency.role] }}</span></p>
  <p v-if="busy && !records" role="status">{{ copy.loading }}</p>
  <AdminRequestError :code="failure" />
  <gcds-button v-if="failure || records" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="reload">{{ copy.reload }}</gcds-button>
  <AdminManualFunding v-if="section === 'funding' && agency.source === 'manual'" :agency="agency"
    :writable="writable" :contexts="records?.contexts" @saved="contextSaved" />
  <template v-if="records">
    <template v-if="section === 'funding'">
      <div v-if="agency.source === 'extension' || readRouteId('record', route.query.record) === undefined">
        <h2>{{ copy.contexts }}</h2>
        <p v-if="!records.contexts.length">{{ copy.noContext }}</p>
        <ul v-else class="production-records">
          <li v-for="item in records.contexts" :key="recordKey(item)">
            <h3 :lang="locale">{{ item.context.title[locale] }}</h3>
            <p>{{ copy[item.context.kind] }} · {{ displayRecordId('context', item.contextId) }} · {{ copy.revision }} {{ item.revision }}</p>
            <dl class="production-meta">
              <dt>{{ copy.source }}</dt><dd>{{ item.connectionId ? copy.extension : copy.manual }} <span v-if="item.connectionId">· {{ displayRecordId('source', item.connectionId) }}</span></dd>
              <dt>{{ copy.streamId }}</dt><dd>{{ displayRecordId('stream', item.context.streamId) }}</dd>
              <dt>{{ copy.opensAt }}</dt><dd>{{ date(item.context.opensAt) }}</dd>
              <dt>{{ copy.closesAt }}</dt><dd>{{ date(item.context.closesAt) }}</dd>
              <dt v-if="item.context.proponentIds.length">{{ copy.proponentIds }}</dt>
              <dd v-if="item.context.proponentIds.length">{{ item.context.proponentIds.map(id => displayRecordId('proponent', id)).join(', ') }}</dd>
            </dl>
            <p><NuxtLink :to="address('/organizations', item)">{{ copy.openLinks }}</NuxtLink></p>
            <p><NuxtLink :to="address('/forms', item)">{{ copy.openForms }}</NuxtLink></p>
          </li>
        </ul>
      </div>
    </template>
    <template v-else-if="section === 'forms' && readRouteId('form', route.params.id)">
      <p><NuxtLink :to="address('/forms', record)">{{ t('forms') }}</NuxtLink></p>
      <AdminFormAuthoring v-if="formId && (form || writable && route.query.create === '1')"
        :key="JSON.stringify([formId, readRouteId('context', route.query.context), readRouteId('source', route.query.source)])" :initial="form"
        :form-id="formId" :agency-id="agency.id" :context="record" :writable="writable" @saved="formSaved" />
      <AdminRequestError v-else code="missing" />
    </template>
    <template v-else>
      <gcds-select v-if="records.contexts.length" select-id="admin-context" name="admin-context" :label="copy.selectContext"
        :lang="locale" :value="record ? recordKey(record) : ''" validate-on="other" @gcdsChange="selectRecord">
        <option value="">{{ copy.choose }}</option>
        <option v-for="item in records.contexts" :key="recordKey(item)" :value="recordKey(item)">
          {{ item.context.title[locale] }} · {{ copy[item.context.kind] }} · {{ displayRecordId('context', item.contextId) }}<template v-if="item.connectionId"> · {{ displayRecordId('source', item.connectionId) }}</template>
        </option>
      </gcds-select>
      <p v-else>{{ copy.noContext }}</p>
      <AdminRequestError v-if="readRouteId('context', route.query.context) && !record" code="missing" />
      <template v-if="section === 'organizations' && record">
        <h2 :lang="locale">{{ record.context.title[locale] }}</h2>
        <AdminOrganizationLinks :key="recordKey(record)" :record="record" :agency-id="agency.id" :links="links"
          :organizations="records.organizations" :writable="writable" @saved="reload" />
      </template>
      <template v-else-if="section === 'forms'">
        <h2>{{ t('forms') }}</h2>
        <p v-if="!records.forms.length">{{ copy.noForms }}</p>
        <ul v-else class="production-records">
          <li v-for="item in records.forms" :key="item.formId">
            <NuxtLink :to="address(`/forms/${item.formId}`, record)" :lang="locale">{{ item.definition.title[locale] }}</NuxtLink>
            <p>{{ copy.revision }} {{ item.revision }} · {{ displayRecordId('form', item.formId) }}</p>
          </li>
        </ul>
        <p v-if="writable && newFormId"><NuxtLink :to="address(`/forms/${newFormId}`, record, true)">{{ copy.newForm }}</NuxtLink></p>
        <AdminPublishForms v-if="record && writable" :key="recordKey(record)"
          :agency-id="agency.id" :record="record" :forms="records.forms" :links="links" :organizations="records.organizations" @published="reload" />
        <AdminPublicationHistory v-if="record && publications.length" :key="recordKey(record)" :agency-id="agency.id"
          :entries="publications" :organizations="records.organizations" :writable="writable" />
      </template>
    </template>
  </template>
</template>

<script setup lang="ts">
import FundingEditor from '~/components/funding/FundingEditor.vue'
import AdminManualContext from './AdminManualContext.vue'
import AdminRequestError from './AdminRequestError.vue'
import { fundingCatalogue } from '~/domain/agencyFunding'
import type { FundingCatalogueSnapshot, SaveFunding } from '~/domain/agencyFunding'
import { agencyBusinessPath } from '~/domain/production'
import type { AgencyEntry, ContextRevision } from '~/domain/production'
import { fundingCopy } from '~/locales/funding'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ agency: AgencyEntry; writable: boolean; contexts?: ContextRevision[] }>()
const emit = defineEmits<{ saved: [context: ContextRevision] }>()
const { locale, localePath } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const path = computed(() => `${agencyBusinessPath(props.agency.id)}/catalogue`)
const agency = computed(() => ({ id: props.agency.id, name: props.agency.name[locale.value], source: props.agency.source }))
const catalogue = shallowRef<FundingCatalogueSnapshot>()
const load = useAdminAction()
const write = useAdminAction()

async function reload() {
  const data = await load.run(() => adminRequest(path.value, fundingCatalogue))
  if (data) catalogue.value = data
}

async function save(input: SaveFunding) {
  if (!catalogue.value || input.agencyId !== props.agency.id || !props.writable) return null
  const id = input.id ?? crypto.randomUUID()
  const record = { ...input.fields, id, kind: input.kind, parentId: input.parentId }
  const { revision, records } = catalogue.value
  const data = await write.run(() => adminRequest(path.value, fundingCatalogue, {
    method: 'PUT',
    body: {
      expectedRevision: revision,
      records: input.id === null ? [...records, record] : records.map(item => item.id === id ? record : item),
    },
  }))
  if (!data) return null
  catalogue.value = data
  return id
}

function contextFor(id: string) {
  return props.contexts?.find(item => item.contextId === id && item.connectionId === null)
}
function contextPath(section: 'forms' | 'organizations', contextId: string) {
  return localePath(`/${section}?${new URLSearchParams({ agency: props.agency.id, context: contextId })}`)
}
onMounted(reload)
</script>

<template>
  <FundingEditor v-if="catalogue" :active-agency="agency" :records="catalogue.records" :editable="writable && !load.busy.value"
    :save="save">
    <template #record="{ record, parent }">
      <template v-if="(record.kind === 'agreement' || record.kind === 'opportunity') && parent?.kind === 'stream'">
        <div v-if="contextFor(record.id)" class="production-actions">
          <p><NuxtLink :to="contextPath('organizations', record.id)">{{ copy.openLinks }}</NuxtLink></p>
          <p><NuxtLink :to="contextPath('forms', record.id)">{{ copy.openForms }}</NuxtLink></p>
        </div>
        <AdminManualContext v-if="writable && contexts" :key="record.id" :agency-id="agency.id"
          :record="record" :stream="parent" :current="contextFor(record.id)" @saved="emit('saved', $event)" />
      </template>
    </template>
    <template #save-error>
      <p v-if="write.failure.value === 'conflict'" role="alert">{{ funding.reloadConflict }}</p>
      <AdminRequestError v-else :code="write.failure.value ?? 'unavailable'" />
    </template>
  </FundingEditor>
  <p v-else-if="load.busy.value" role="status">{{ copy.loading }}</p>
  <AdminRequestError :code="load.failure.value" />
  <gcds-button v-if="catalogue || load.failure.value" button-role="secondary" :lang="locale"
    :disabled="load.busy.value || write.busy.value" @gcdsClick="reload">{{ funding.reloadCatalogue }}</gcds-button>
</template>

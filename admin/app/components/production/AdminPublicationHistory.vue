<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { agencyBusinessPath, publicationStatus } from '~/domain/production'
import type { PortalOrganization, PublicationEntry, PublicationStatus } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ agencyId: string; entries: PublicationEntry[]; organizations: PortalOrganization[]; writable: boolean }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const { run, busy, failure } = useAdminAction()
const selected = ref('')
const statusText = { published: 'publicationDelivered', pending: 'publicationPending', superseded: 'publicationSuperseded' } as const
const checked = shallowRef<Record<string, PublicationStatus['status']>>({})

function status(item: PublicationEntry) {
  return checked.value[item.publicationId] ?? (item.deliveredAt ? 'published' : item.terminalError ? 'superseded' : 'pending')
}
function organizationName(id: string) {
  return props.organizations.find(organization => organization.id === id)?.name ?? displayRecordId('organization', id)
}
async function check(id: string, retry = false) {
  if (busy.value) return
  selected.value = id
  const result = await run(() => adminRequest(`${agencyBusinessPath(props.agencyId)}/publications/${id}`, publicationStatus,
    retry ? { method: 'POST', body: {} } : undefined))
  if (result) checked.value = { ...checked.value, [id]: result.status }
}
</script>

<template>
  <h2>{{ copy.publicationHistory }}</h2>
  <ul class="production-records">
    <li v-for="item in entries" :key="item.publicationId">
      <h3>{{ organizationName(item.payload.link.organizationId) }}</h3>
      <p>{{ displayRecordId('publication', item.publicationId) }}<br>{{ copy.contexts }} · {{ copy.revision }} {{ item.payload.contextRevision }}<br>
        {{ copy.portalOrganization }} · {{ copy.revision }} {{ item.payload.link.revision }}</p>
      <template v-for="bundle in item.payload.bundles" :key="bundle.subject">
        <h4>{{ copy[bundle.subject] }}</h4>
        <ol>
          <li v-for="form in bundle.forms" :key="form.formId">{{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }}</li>
        </ol>
      </template>
      <p role="status">{{ copy[statusText[status(item)]] }}</p>
      <AdminRequestError v-if="selected === item.publicationId" :code="failure" />
      <div class="production-actions">
        <gcds-button button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="check(item.publicationId)">
          {{ copy.checkPublication }} · {{ displayRecordId('publication', item.publicationId) }}
        </gcds-button>
        <gcds-button v-if="writable && status(item) === 'pending'" button-role="secondary" :lang="locale" :disabled="busy"
          @gcdsClick="check(item.publicationId, true)">{{ copy.retryPublication }} · {{ displayRecordId('publication', item.publicationId) }}</gcds-button>
      </div>
    </li>
  </ul>
</template>

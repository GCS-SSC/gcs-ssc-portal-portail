<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { agencyBusinessPath, productionId } from '~/domain/production'
import type { ContextRevision, LinkRevision, PortalOrganization } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ agencyId: string; record: ContextRevision; links: LinkRevision[]; organizations: PortalOrganization[]; writable: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const { locale, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const organizationId = ref('')
const proponentId = ref('')
const editLink = shallowRef<LinkRevision>()
const unlinkLink = shallowRef<LinkRevision>()
const unlinkDialog = useTemplateRef<HTMLDialogElement>('unlinkDialog')
const form = useTemplateRef<HTMLFormElement>('form')
const status = ref<'linkSaved' | 'unlinked'>()
let newLinkId = crypto.randomUUID()
const sourceHasProponents = computed(() => props.record.context.proponentIds.length > 0)
const candidates = computed(() => props.organizations.filter(organization => !props.links.some(link => link.organizationId === organization.id)
  || editLink.value?.organizationId === organization.id))
function organizationName(id: string) {
  return props.organizations.find(organization => organization.id === id)?.name ?? displayRecordId('organization', id)
}

function edit(link: LinkRevision) {
  status.value = undefined
  failure.value = undefined
  editLink.value = link
  organizationId.value = link.organizationId
  proponentId.value = link.proponentId
  form.value?.querySelector<HTMLElement>('[name=proponent]')?.focus()
}

function reset() {
  organizationId.value = ''
  proponentId.value = ''
  editLink.value = undefined
  newLinkId = crypto.randomUUID()
}

async function persist(link: LinkRevision | undefined, active: boolean) {
  status.value = undefined
  const org = productionId.safeParse(active ? organizationId.value.trim() : link?.organizationId)
  const proponent = productionId.safeParse(active ? proponentId.value.trim() : link?.proponentId)
  if (!org.success || !proponent.success
    || (active && sourceHasProponents.value && !props.record.context.proponentIds.includes(proponent.data))) {
    failure.value = 'invalid'
    return
  }
  const result = await run(async () => {
    await adminRequest(`${agencyBusinessPath(props.agencyId)}/links/${link?.id ?? newLinkId}`, z.unknown(), {
      method: 'PUT',
      body: {
        contextId: props.record.contextId, organizationId: org.data, proponentId: proponent.data,
        expectedRevision: link?.revision ?? 0, connectionId: active ? props.record.connectionId : link?.connectionId, active,
      },
    })
    return true
  })
  if (!result) return
  status.value = active ? 'linkSaved' : 'unlinked'
  reset()
  emit('saved')
}

function askUnlink(link: LinkRevision) {
  unlinkLink.value = link
  unlinkDialog.value?.showModal()
}
function confirmUnlink() {
  const link = unlinkLink.value
  unlinkDialog.value?.close()
  if (link) void persist(link, false)
}
</script>

<template>
  <p v-if="!links.length">{{ copy.noLinks }}</p>
  <ul v-else class="production-records">
    <li v-for="link in links" :key="link.id">
      <strong>{{ organizationName(link.organizationId) }}</strong> · {{ copy[link.active ? 'active' : 'inactive'] }}
      <p>{{ copy.proponent }} · {{ displayRecordId('proponent', link.proponentId) }}<br>{{ copy.revision }} {{ link.revision }}</p>
      <div v-if="writable" class="production-actions">
        <gcds-button button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="edit(link)">
          {{ copy.edit }} · {{ organizationName(link.organizationId) }}
        </gcds-button>
        <gcds-button v-if="link.active" button-role="danger" :lang="locale" :disabled="busy" @gcdsClick="askUnlink(link)">
          {{ copy.unlink }} · {{ organizationName(link.organizationId) }}
        </gcds-button>
      </div>
    </li>
  </ul>
  <template v-if="writable">
    <h2>{{ editLink ? `${copy.edit} · ${organizationName(editLink.organizationId)}` : copy.newLink }}</h2>
    <form ref="form" class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="persist(editLink, true)">
      <AdminRequestError :code="failure" />
      <p v-if="status" role="status">{{ copy[status] }}</p>
      <gcds-select select-id="link-organization" name="organization" :label="copy.portalOrganization" required
        validate-on="other" :lang="locale" :value="organizationId" :disabled="busy || Boolean(editLink)" @gcdsChange="organizationId = adminInput($event)">
        <option value="">{{ copy.choose }}</option>
        <option v-for="organization in candidates" :key="organization.id" :value="organization.id">{{ organization.name }} · {{ displayRecordId('organization', organization.id) }}</option>
      </gcds-select>
      <gcds-select v-if="sourceHasProponents" select-id="link-proponent" name="proponent" :label="copy.proponent"
        required validate-on="other" :lang="locale" :value="proponentId" :disabled="busy" @gcdsChange="proponentId = adminInput($event)">
        <option value="">{{ copy.choose }}</option>
        <option v-for="id in record.context.proponentIds" :key="id" :value="id">{{ displayRecordId('proponent', id) }}</option>
      </gcds-select>
      <gcds-input v-else input-id="link-proponent" name="proponent" :label="copy.proponentId" required
        validate-on="other" :lang="locale" :value="proponentId" :disabled="busy" @gcdsInput="proponentId = adminInput($event)" />
      <p v-if="!candidates.length">{{ copy.noLinkCandidates }}</p>
      <div class="production-actions">
        <gcds-button type="submit" :lang="locale" :disabled="busy || !candidates.length">{{ copy.confirmLink }}</gcds-button>
        <gcds-button v-if="editLink" type="button" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="reset">{{ t('cancel') }}</gcds-button>
      </div>
    </form>
  </template>
  <dialog ref="unlinkDialog" aria-labelledby="unlink-production-title">
    <h2 id="unlink-production-title">{{ copy.unlinkTitle }}</h2>
    <p><strong>{{ unlinkLink ? organizationName(unlinkLink.organizationId) : '' }}</strong></p>
    <p>{{ copy.unlinkBody }}</p>
    <div class="dialog-actions">
      <gcds-button autofocus button-role="secondary" :lang="locale" @gcdsClick="unlinkDialog?.close()">{{ t('cancel') }}</gcds-button>
      <gcds-button button-role="danger" :lang="locale" @gcdsClick="confirmUnlink">{{ copy.unlink }}</gcds-button>
    </div>
  </dialog>
</template>

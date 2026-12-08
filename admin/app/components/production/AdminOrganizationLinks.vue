<script setup lang="ts">
import { displayRecordId, readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { agencyBusinessPath, portalOrganization, productionId } from '~/domain/production'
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
const showEditor = ref(false)
const editorHeading = useTemplateRef<HTMLHeadingElement>('editorHeading')
const newLinkButton = useTemplateRef<HTMLElement>('newLinkButton')
const status = ref<'linkSaved' | 'unlinked'>()
let newLinkId: string | undefined
const sourceHasProponents = computed(() => props.record.context.proponentIds.length > 0)
const organizationSearch = ref('')
const appliedSearch = ref('')
const organizationPage = ref(1)
const candidatePage = z.object({ items: z.array(portalOrganization), hasMore: z.boolean() })
const lookupResults = shallowRef<z.infer<typeof candidatePage>>()
const lookup = useAdminAction()
const candidates = computed(() => editLink.value
  ? props.organizations.filter(organization => organization.id === editLink.value?.organizationId)
  : lookupResults.value?.items ?? [])

async function loadCandidates() {
  const query = new URLSearchParams({
    q: appliedSearch.value, page: String(organizationPage.value), context: props.record.contextId,
  })
  const data = await lookup.run(() => adminRequest(
    agencyBusinessPath(props.agencyId) + '/organization-candidates?' + query, candidatePage,
  ))
  if (data && showEditor.value) {
    lookupResults.value = data
    if (!editLink.value && !data.items.some(item => item.id === organizationId.value)) organizationId.value = ''
  }
}

function searchOrganizations() {
  appliedSearch.value = organizationSearch.value.trim()
  organizationPage.value = 1
  void loadCandidates()
}

function moveOrganizationPage(next: number) {
  organizationPage.value = next
  void loadCandidates()
}


const organizationNames = computed(() => new Map(props.organizations.map(organization => [organization.id, organization.name])))
function organizationName(id: string) {
  return organizationNames.value.get(id) ?? displayRecordId('organization', id)
}

const linkedSearch = ref('')
const linkedPage = ref(1)
const linkedPageSize = 25
const matchingLinks = computed(() => {
  const query = linkedSearch.value.trim().toLowerCase()
  return props.links.filter(link => organizationName(link.organizationId).toLowerCase().includes(query))
    .sort((left, right) => organizationName(left.organizationId).localeCompare(organizationName(right.organizationId), locale.value)
      || left.id.localeCompare(right.id))
})
const visibleLinks = computed(() => matchingLinks.value.slice(
  (linkedPage.value - 1) * linkedPageSize, linkedPage.value * linkedPageSize,
))
watch(() => matchingLinks.value.length, length => {
  linkedPage.value = Math.min(linkedPage.value, Math.max(1, Math.ceil(length / linkedPageSize)))
})

function filterLinkedOrganizations(event: Event) {
  linkedSearch.value = adminInput(event)
  linkedPage.value = 1
}

let editTrigger: HTMLElement | undefined

async function openNewLink() {
  editTrigger = newLinkButton.value ?? undefined
  status.value = undefined
  failure.value = undefined
  showEditor.value = true
  await nextTick()
  editorHeading.value?.focus()
  await loadCandidates()
}

async function edit(link: LinkRevision, event: Event) {
  editTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  status.value = undefined
  failure.value = undefined
  showEditor.value = true
  editLink.value = link
  organizationId.value = link.organizationId
  proponentId.value = sourceHasProponents.value ? link.proponentId : displayRecordId('proponent', link.proponentId)
  await nextTick()
  form.value?.querySelector<HTMLElement>('[name=proponent]')?.focus()
}

function reset() {
  organizationId.value = ''
  proponentId.value = ''
  editLink.value = undefined
  showEditor.value = false
  organizationSearch.value = ''
  appliedSearch.value = ''
  organizationPage.value = 1
  lookupResults.value = undefined
  newLinkId = undefined
}

async function cancelEdit() {
  reset()
  await nextTick()
  editTrigger?.focus()
  editTrigger = undefined
}

async function persist(link: LinkRevision | undefined, active: boolean) {
  status.value = undefined
  const org = productionId.safeParse(active ? organizationId.value.trim() : link?.organizationId)
  const proponent = productionId.safeParse(active ? sourceHasProponents.value ? proponentId.value : readRouteId('proponent', proponentId.value.trim()) : link?.proponentId)
  if (!org.success || !proponent.success
    || (active && sourceHasProponents.value && !props.record.context.proponentIds.includes(proponent.data))) {
    failure.value = 'invalid'
    return
  }
  const result = await run(async () => {
    const id = link?.id ?? (newLinkId ??= await allocateAdminRecordId(props.agencyId))
    await adminRequest(`${agencyBusinessPath(props.agencyId)}/links/${id}`, z.unknown(), {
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
  if (active) await cancelEdit()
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
  <gcds-button v-if="writable" v-show="!showEditor" ref="newLinkButton" :lang="locale" :disabled="busy || lookup.busy.value"
    @gcdsClick="openNewLink">{{ copy.newLink }}</gcds-button>
  <gcds-input v-if="links.length > linkedPageSize" input-id="linked-organization-search" name="linked-organization-search"
    :label="copy.searchLinkedOrganizations" :lang="locale" :value="linkedSearch" maxlength="120"
    validate-on="other" @gcdsInput="filterLinkedOrganizations" />
  <p v-if="!links.length">{{ copy.noLinks }}</p>
  <p v-else-if="!visibleLinks.length" role="status">{{ copy.noOrganizationMatches }}</p>
  <ul v-else class="linked-organizations">
    <li v-for="link in visibleLinks" :key="link.id">
      <h3>{{ organizationName(link.organizationId) }}</h3>
      <p class="link-meta">{{ copy[link.active ? 'active' : 'inactive'] }} · {{ copy.proponent }} · {{ displayRecordId('proponent', link.proponentId) }} · {{ copy.revision }} {{ link.revision }}</p>
      <div v-if="writable" class="production-actions">
        <gcds-button button-role="secondary" :lang="locale" :disabled="busy || showEditor" @gcdsClick="edit(link, $event)">
          {{ copy.edit }} · {{ organizationName(link.organizationId) }}
        </gcds-button>
        <gcds-button v-if="link.active" button-role="danger" :lang="locale" :disabled="busy || showEditor" @gcdsClick="askUnlink(link)">
          {{ copy.unlink }} · {{ organizationName(link.organizationId) }}
        </gcds-button>
      </div>
    </li>
  </ul>
  <nav v-if="linkedPage > 1 || matchingLinks.length > linkedPageSize" class="production-actions" :aria-label="copy.linkedOrganizations">
    <gcds-button v-if="linkedPage > 1" :lang="locale" button-role="secondary" @gcdsClick="linkedPage -= 1">{{ copy.previousPage }}</gcds-button>
    <span>{{ copy.pageNumber }} {{ linkedPage }}</span>
    <gcds-button v-if="linkedPage * linkedPageSize < matchingLinks.length" :lang="locale" button-role="secondary"
      @gcdsClick="linkedPage += 1">{{ copy.nextPage }}</gcds-button>
  </nav>
  <AdminRequestError :code="failure" />
  <p v-if="status" role="status">{{ copy[status] }}</p>
  <template v-if="writable && showEditor">
    <h3 id="organization-link-editor" ref="editorHeading" tabindex="-1">{{ editLink ? `${copy.edit} · ${organizationName(editLink.organizationId)}` : copy.newLink }}</h3>
    <form v-if="!editLink" class="production-actions organization-search" @submit.prevent="searchOrganizations">
      <gcds-input input-id="organization-search" name="organization-search" :label="copy.searchOrganizations" :lang="locale"
        :value="organizationSearch" maxlength="120" validate-on="other" @gcdsInput="organizationSearch = adminInput($event)" />
      <gcds-button type="submit" :lang="locale" :disabled="lookup.busy.value">{{ copy.search }}</gcds-button>
    </form>
    <p v-if="lookup.busy.value" role="status">{{ copy.loading }}</p>
    <AdminRequestError :code="lookup.failure.value" />
    <p v-if="lookupResults && !lookup.busy.value && !candidates.length">{{ appliedSearch ? copy.noOrganizationMatches : copy.noLinkCandidates }}</p>
    <form v-if="candidates.length" ref="form" class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="persist(editLink, true)">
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
      <div class="production-actions">
        <gcds-button type="submit" :lang="locale" :disabled="busy || !candidates.length">{{ copy.confirmLink }}</gcds-button>
        <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="cancelEdit">{{ t('cancel') }}</gcds-button>
      </div>
    </form>
    <gcds-button v-if="!candidates.length" type="button" button-role="secondary" :lang="locale"
      @gcdsClick="cancelEdit">{{ t('cancel') }}</gcds-button>
    <nav v-if="!editLink && (organizationPage > 1 || lookupResults?.hasMore)" class="production-actions" :aria-label="copy.organizationPages">
      <gcds-button v-if="organizationPage > 1" :lang="locale" button-role="secondary" :disabled="lookup.busy.value"
        @gcdsClick="moveOrganizationPage(organizationPage - 1)">{{ copy.previousPage }}</gcds-button>
      <span>{{ copy.pageNumber }} {{ organizationPage }}</span>
      <gcds-button v-if="lookupResults?.hasMore" :lang="locale" button-role="secondary" :disabled="lookup.busy.value"
        @gcdsClick="moveOrganizationPage(organizationPage + 1)">{{ copy.nextPage }}</gcds-button>
    </nav>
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


<style scoped>
.organization-search { align-items: end; }
.organization-search gcds-input { --gcds-input-margin: 0; }
.linked-organizations { list-style: none; margin: 0; padding: 0; }
.linked-organizations li { border-block-start: 1px solid var(--gcds-border-default); padding-block: var(--gcds-spacing-250); }
.linked-organizations h3 { margin: 0; }
.link-meta { font: var(--gcds-font-text-small); color: var(--gcds-text-secondary); margin-block: var(--gcds-spacing-100); }
</style>

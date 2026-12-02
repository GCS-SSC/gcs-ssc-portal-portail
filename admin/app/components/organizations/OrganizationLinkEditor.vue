<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { BilingualText, GcsOrganization, GcsOrganizationId, OrganizationLink, PortalOrganization } from '~/domain/organizations'
import { formatOrganizationText, organizationCopy } from '~/locales/organizations'

const props = defineProps<{
  portalOrganization: PortalOrganization
  link: OrganizationLink | null
  gcsOrganizations: readonly GcsOrganization[]
}>()

type PendingChange =
  | { kind: 'link'; portal: PortalOrganization; next: GcsOrganization; expected: null }
  | { kind: 'change'; portal: PortalOrganization; previous: GcsOrganization; next: GcsOrganization; expected: GcsOrganizationId }
  | { kind: 'unlink'; portal: PortalOrganization; previous: GcsOrganization; expected: GcsOrganizationId }
type Feedback =
  | { kind: 'saved' | 'changed'; portal: BilingualText; target: BilingualText }
  | { kind: 'unlinked'; portal: BilingualText }
  | { kind: 'unchanged' }

const { locale } = useLocale()
const { setDirty, resetGeneration } = useAdminDemo()
const { changeLink } = useOrganizations()
const messages = computed(() => organizationCopy(locale.value))
const selected = ref<GcsOrganizationId | ''>(props.link?.gcsOrganizationId ?? '')
const error = ref<'chooseError' | 'invalidError' | 'staleError' | null>(null)
const pending = shallowRef<PendingChange | null>(null)
const feedback = shallowRef<Feedback | null>(null)
const dialog = ref<HTMLDialogElement | null>(null)
const cancelButton = ref<HTMLElement | null>(null)
const errorSummary = ref<HTMLElement | null>(null)
const feedbackRegion = ref<HTMLElement | null>(null)
let dialogOpener: HTMLElement | null = null
let focusReceiptOnClose = false
let focusRequest = 0
let disposed = false

const currentGcs = computed(() => props.gcsOrganizations.find(organization => organization.id === props.link?.gcsOrganizationId) ?? null)
const selectedGcs = computed(() => props.gcsOrganizations.find(organization => organization.id === selected.value) ?? null)
const dirty = computed(() => selected.value !== (props.link?.gcsOrganizationId ?? ''))
const selectedHint = computed(() => selectedGcs.value
  ? formatOrganizationText(dirty.value ? messages.value.selectedHint : messages.value.committedHint, { name: selectedGcs.value.name[locale.value], id: selectedGcs.value.id })
  : messages.value.selectionHint)
const errorMessage = computed(() => error.value ? messages.value[error.value] : '')
const errorLinks = computed(() => JSON.stringify(error.value ? { '#gcs-organization': errorMessage.value } : {}))
const linkedDate = computed(() => props.link ? new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium' }).format(new Date(props.link.linkedAt)) : '')
const confirmationTitle = computed(() => {
  const change = pending.value
  if (!change) return ''
  return formatOrganizationText(change.kind === 'link' ? messages.value.linkTitle : change.kind === 'change' ? messages.value.changeTitle : messages.value.unlinkTitle, { portal: change.portal.name[locale.value] })
})
const confirmationDescription = computed(() => {
  const change = pending.value
  if (!change) return ''
  const variables = { portal: change.portal.name[locale.value], portalId: change.portal.id }
  if (change.kind === 'link') return formatOrganizationText(messages.value.linkDescription, { ...variables, next: change.next.name[locale.value], nextId: change.next.id })
  if (change.kind === 'change') return formatOrganizationText(messages.value.changeDescription, { ...variables, previous: change.previous.name[locale.value], previousId: change.previous.id, next: change.next.name[locale.value], nextId: change.next.id })
  return formatOrganizationText(messages.value.unlinkDescription, { ...variables, previous: change.previous.name[locale.value], previousId: change.previous.id })
})
const feedbackTitle = computed(() => feedback.value?.kind === 'saved' ? messages.value.savedTitle : feedback.value?.kind === 'changed' ? messages.value.changedTitle : feedback.value?.kind === 'unlinked' ? messages.value.unlinkedTitle : messages.value.unchangedTitle)
const feedbackMessage = computed(() => {
  const receipt = feedback.value
  if (!receipt || receipt.kind === 'unchanged') return messages.value.unchangedMessage
  if (receipt.kind === 'unlinked') return formatOrganizationText(messages.value.unlinkedMessage, { portal: receipt.portal[locale.value] })
  return formatOrganizationText(messages.value.savedMessage, { portal: receipt.portal[locale.value], gcs: receipt.target[locale.value] })
})

watch(dirty, setDirty, { immediate: true })
watch(() => props.portalOrganization.id, () => { cancelSelection(); feedback.value = null; closeConfirmation() })
watch(() => props.link?.gcsOrganizationId ?? '', () => { selected.value = props.link?.gcsOrganizationId ?? ''; error.value = null; focusRequest++ })
watch(resetGeneration, () => { cancelSelection(); feedback.value = null; closeConfirmation() })

function selectGcs(event: Event) {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return
  const candidate = props.gcsOrganizations.find(organization => organization.id === event.detail)
  selected.value = candidate?.id ?? ''
  error.value = event.detail && !candidate ? 'invalidError' : null
  feedback.value = null
  focusRequest++
}

function cancelSelection() {
  selected.value = props.link?.gcsOrganizationId ?? ''
  error.value = null
  feedback.value = null
  focusRequest++
}

async function focusErrors() {
  const request = ++focusRequest
  await nextTick()
  const summary = errorSummary.value
  if (!summary) return
  await customElements.whenDefined('gcds-error-summary')
  if ('componentOnReady' in summary && typeof summary.componentOnReady === 'function') await summary.componentOnReady()
  requestAnimationFrame(() => {
    if (!disposed && summary.isConnected && request === focusRequest) summary.focus()
  })
}

async function openConfirmation(change: PendingChange) {
  pending.value = change
  dialogOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  await nextTick()
  dialog.value?.showModal()
  await nextTick()
  cancelButton.value?.focus()
}

function prepareLink() {
  const next = selectedGcs.value
  if (!next) { error.value = selected.value ? 'invalidError' : 'chooseError'; void focusErrors(); return }
  error.value = null
  const previous = currentGcs.value
  if (previous?.id === next.id) {
    feedback.value = { kind: 'unchanged' }
    void nextTick(() => feedbackRegion.value?.focus())
    return
  }
  if (previous) void openConfirmation({ kind: 'change', portal: props.portalOrganization, previous, next, expected: previous.id })
  else void openConfirmation({ kind: 'link', portal: props.portalOrganization, next, expected: null })
}

function prepareUnlink() {
  if (currentGcs.value) void openConfirmation({ kind: 'unlink', portal: props.portalOrganization, previous: currentGcs.value, expected: currentGcs.value.id })
}

function closeConfirmation() {
  dialog.value?.close()
}

function dialogClosed() {
  pending.value = null
  if (focusReceiptOnClose) { focusReceiptOnClose = false; void nextTick(() => feedbackRegion.value?.focus()) }
  else if (dialogOpener?.isConnected) dialogOpener.focus()
  dialogOpener = null
}

function confirmChange() {
  const change = pending.value
  if (!change) return
  const result = changeLink({ portalOrganizationId: change.portal.id, gcsOrganizationId: change.kind === 'unlink' ? null : change.next.id, expectedGcsOrganizationId: change.expected })
  if (result.kind === 'stale' || result.kind === 'invalid') {
    closeConfirmation()
    error.value = result.kind === 'stale' ? 'staleError' : 'invalidError'
    void focusErrors()
    return
  }
  selected.value = change.kind === 'unlink' ? '' : change.next.id
  error.value = null
  feedback.value = result.kind === 'unchanged' ? { kind: 'unchanged' } : change.kind === 'unlink'
    ? { kind: 'unlinked', portal: change.portal.name }
    : { kind: change.kind === 'change' ? 'changed' : 'saved', portal: change.portal.name, target: change.next.name }
  focusReceiptOnClose = true
  setDirty(false)
  closeConfirmation()
}

onBeforeUnmount(() => {
  disposed = true
  focusRequest++
  dialog.value?.close()
  setDirty(false)
})
</script>

<template>
  <div>
    <div v-if="feedback" ref="feedbackRegion" tabindex="-1" role="status" class="link-feedback">
      <gcds-notice :lang="locale" notice-role="success" :notice-title="feedbackTitle" notice-title-tag="h3"><p>{{ feedbackMessage }}</p></gcds-notice>
    </div>

    <dl v-if="currentGcs" class="link-summary">
      <div><dt>{{ messages.currentGcs }}</dt><dd>{{ currentGcs.name[locale] }}</dd></div>
      <div><dt>{{ messages.gcsId }}</dt><dd class="record-id">{{ displayRecordId('organization', currentGcs.id) }}</dd></div>
      <div><dt>{{ messages.gcsReference }}</dt><dd>{{ currentGcs.reference }}</dd></div>
      <div><dt>{{ messages.linkedOn }}</dt><dd>{{ linkedDate }}</dd></div>
    </dl>
    <p v-else>{{ messages.noLink }}</p>

    <form class="link-form" novalidate @submit.prevent.stop="prepareLink">
      <gcds-error-summary v-if="error" ref="errorSummary" tabindex="-1" role="group" :aria-label="messages.errorHeading" :lang="locale" :heading="messages.errorHeading" :error-links="errorLinks" :listen="false" />
      <gcds-select id="gcs-organization" select-id="gcs-organization" name="gcs-organization" :lang="locale" :label="messages.selectGcs" :hint="selectedHint" :value="selected" :error-message="errorMessage" required validate-on="other" @gcdsChange="selectGcs">
        <option value="">{{ messages.chooseGcs }}</option>
        <option v-for="organization in gcsOrganizations" :key="organization.id" :value="organization.id">{{ organization.name[locale] }} — {{ displayRecordId('organization', organization.id) }}</option>
      </gcds-select>
      <p v-if="dirty" class="dirty-status" role="status">{{ messages.dirty }}</p>
      <div class="link-actions">
        <gcds-button type="submit" :lang="locale">{{ link ? messages.changeLink : messages.linkOrganization }}</gcds-button>
        <gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="cancelSelection">{{ messages.cancelChanges }}</gcds-button>
        <gcds-button v-if="link" type="button" button-role="danger" :lang="locale" @gcdsClick="prepareUnlink">{{ messages.unlink }}</gcds-button>
      </div>
      <p class="demo-note">{{ messages.cardinality }}</p>
    </form>

    <dialog ref="dialog" class="link-dialog" aria-labelledby="link-dialog-title" aria-describedby="link-dialog-description" @cancel.prevent="closeConfirmation" @close="dialogClosed">
      <h2 id="link-dialog-title">{{ confirmationTitle }}</h2>
      <p id="link-dialog-description">{{ confirmationDescription }}</p>
      <p>{{ messages.sourceSafe }}</p>
      <div class="link-actions">
        <gcds-button ref="cancelButton" type="button" button-role="secondary" :lang="locale" @gcdsClick="closeConfirmation">{{ messages.cancel }}</gcds-button>
        <gcds-button type="button" :button-role="pending?.kind === 'unlink' ? 'danger' : 'primary'" :lang="locale" @gcdsClick="confirmChange">{{ pending?.kind === 'unlink' ? messages.confirmUnlink : pending?.kind === 'change' ? messages.confirmChange : messages.confirmLink }}</gcds-button>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.link-summary { margin: 0 0 1.5rem; }
.link-summary > div { display: grid; grid-template-columns: minmax(10rem, 14rem) minmax(0, 1fr); gap: .75rem; margin-block: .4rem; }
.link-summary dt { font-weight: 700; }
.link-summary dd { margin: 0; overflow-wrap: anywhere; }
.record-id { font-size: .88em; color: #555; }
.link-form { max-width: 48rem; }
.link-form gcds-select { display: block; min-width: 0; max-width: 100%; }
.link-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; margin-block: 1.25rem; }
.link-actions gcds-button { max-width: 100%; }
.demo-note { color: #555; font-size: .95em; max-width: 65ch; }
.dirty-status { margin-block: .75rem 0; font-size: .95em; font-weight: 700; }
.link-feedback { margin-block: 1.5rem; }
.link-feedback:focus { outline: 3px solid #0535d2; outline-offset: 3px; }
.link-dialog { border: 0; border-radius: 0; padding: 1.5rem 2rem; max-width: min(40rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); overflow-y: auto; color: #333; box-sizing: border-box; }
.link-dialog::backdrop { background: rgb(0 0 0 / .5); }
.link-dialog h2 { margin-block: 0 1rem; font-size: 1.5rem; }
.link-dialog p { max-width: 65ch; overflow-wrap: anywhere; }
@media (max-width: 47.99rem) { .link-summary > div { grid-template-columns: minmax(0, 1fr); gap: .15rem; margin-block: .75rem; } .link-dialog { padding: 1.25rem; } .link-dialog .link-actions { flex-direction: column; align-items: stretch; } }
</style>

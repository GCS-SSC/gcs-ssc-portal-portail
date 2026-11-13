<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue'
import { maximumPublishedRevisions, validateDefinition } from '../../domain/forms'
import type { DefinitionIssue, FormRecord, PublishedRevision } from '../../domain/forms'
import type { SurveyDefinition } from '../../survey'
import { formsCopy } from '../../locales/forms'
import FormEditor from '../../components/forms/FormEditor.vue'
import FormPreview from '../../components/forms/FormPreview.vue'

const route = useRoute()
const { locale, localePath } = useLocale()
const demo = useAdminDemo()
const store = useForms()
const copy = computed(() => formsCopy[locale.value])
const formId = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
const record = computed(() => store.forms.value.find(item => item.id === formId.value))
const working = shallowRef<SurveyDefinition | null>(null)
const nextQuestionSequence = ref(1)
const baseline = ref('')
const issues = ref<DefinitionIssue[]>([])
const feedback = ref<'saved' | 'published' | 'recovered' | 'discarded' | null>(null)
const feedbackElement = ref<HTMLElement | null>(null)
const editor = ref<InstanceType<typeof FormEditor> | null>(null)
const editorGeneration = ref(0)
const mode = ref<'configure' | 'preview'>('configure')
const preview = shallowRef<{ identity: string; definition: SurveyDefinition; revisionNumber: number | null } | null>(null)
const previewLanguage = ref<'en' | 'fr'>(locale.value)
const previewRevision = computed(() => mode.value === 'preview' && preview.value?.revisionNumber !== null
  ? record.value?.published.find(revision => revision.number === preview.value?.revisionNumber) : undefined)
const publishDialog = ref<HTMLDialogElement | null>(null)
const recoveryDialog = ref<HTMLDialogElement | null>(null)
const publishCancel = ref<HTMLElement | null>(null)
const recoveryCancel = ref<HTMLElement | null>(null)
let dialogOpener: HTMLElement | null = null
const currentIdentity = computed(() => working.value ? JSON.stringify({ definition: working.value, nextQuestionSequence: nextQuestionSequence.value }) : '')
const dirty = computed(() => Boolean(working.value && currentIdentity.value !== baseline.value))
const feedbackText = computed(() => {
  if (feedback.value === 'saved') return store.storageStatus.value === 'ready' ? copy.value.saved : copy.value.savedTemporary
  if (feedback.value === 'published') return store.storageStatus.value === 'ready' ? copy.value.published : copy.value.publishedTemporary
  if (feedback.value === 'recovered') return store.storageStatus.value === 'ready' ? copy.value.recovered : copy.value.recoveredTemporary
  return feedback.value ? copy.value[feedback.value] : ''
})
const feedbackTitle = computed(() => {
  if (feedback.value !== 'discarded' && store.storageStatus.value !== 'ready') return copy.value.temporaryTitle
  if (feedback.value === 'saved') return copy.value.savedTitle
  if (feedback.value === 'published') return copy.value.publishedTitle
  if (feedback.value === 'recovered') return copy.value.recoveredTitle
  return feedback.value === 'discarded' ? copy.value.discardedTitle : ''
})
const feedbackRole = computed(() => feedback.value !== 'discarded' && store.storageStatus.value !== 'ready' ? 'warning' : 'success')
function dateLabel(instant: string) { return new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(instant)) }

function restore(recordValue: FormRecord) {
  working.value = structuredClone(toRaw(recordValue.draft.definition))
  nextQuestionSequence.value = recordValue.nextQuestionSequence
  baseline.value = currentIdentity.value
  issues.value = []
}
function load() {
  publishDialog.value?.close()
  recoveryDialog.value?.close()
  const current = record.value
  working.value = null
  preview.value = null
  previewLanguage.value = locale.value
  mode.value = 'configure'
  feedback.value = null
  issues.value = []
  editorGeneration.value++
  if (current) restore(current)
  demo.setDirty(false)
}
function updateDefinition(definition: SurveyDefinition) {
  working.value = definition
  issues.value = []
  feedback.value = null
  preview.value = null
}
async function invalid(nextIssues: DefinitionIssue[]) {
  issues.value = nextIssues
  mode.value = 'configure'
  await nextTick()
  await editor.value?.focusErrors()
}
async function announce(kind: 'saved' | 'published' | 'recovered' | 'discarded') {
  feedback.value = kind
  await nextTick()
  feedbackElement.value?.focus()
}
async function save() {
  if (!record.value || !working.value) return
  const result = store.save({ record: record.value, definition: working.value, nextQuestionSequence: nextQuestionSequence.value })
  if (result.kind === 'invalid') { await invalid(result.issues); return }
  restore(result.record)
  await announce('saved')
}
async function openPreview(revision?: PublishedRevision) {
  if (!working.value) return
  const validation = validateDefinition(revision?.definition ?? working.value)
  if (validation.kind === 'invalid') { await invalid(validation.issues); return }
  const revisionNumber = revision?.number ?? null
  const identity = JSON.stringify({ revisionNumber, definition: validation.definition })
  if (preview.value?.identity !== identity) preview.value = { identity, definition: validation.definition, revisionNumber }
  mode.value = 'preview'
  await nextTick()
  document.querySelector<HTMLElement>('.form-preview h2')?.focus()
}
async function configure() {
  mode.value = 'configure'
  await nextTick()
  document.getElementById('forms-mode-heading')?.focus()
}
function changePreviewLanguage(event: Event) {
  const target = event.target
  if (!target || !('value' in target)) return
  if (target.value === 'en' || target.value === 'fr') previewLanguage.value = target.value
}
async function discard() {
  if (!record.value || !await demo.requestDiscard()) return
  restore(record.value)
  preview.value = null
  editorGeneration.value++
  await announce('discarded')
}
async function openPublish(event: Event) {
  if (!working.value) return
  const validation = validateDefinition(working.value)
  if (validation.kind === 'invalid') { await invalid(validation.issues); return }
  dialogOpener = event.currentTarget instanceof HTMLElement ? event.currentTarget : document.activeElement instanceof HTMLElement ? document.activeElement : null
  publishDialog.value?.showModal()
  await customElements.whenDefined('gcds-button')
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (publishDialog.value?.open) publishCancel.value?.focus()
}
async function restoreDialogFocus() {
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (dialogOpener?.isConnected) dialogOpener.focus()
}
async function closePublish() { publishDialog.value?.close(); await restoreDialogFocus() }
async function publish() {
  if (!record.value || !working.value) return
  const result = store.publish({ record: record.value, definition: working.value, nextQuestionSequence: nextQuestionSequence.value })
  await closePublish()
  if (result.kind === 'invalid') { await invalid(result.issues); return }
  restore(result.record)
  await announce('published')
}
async function openRecovery(event: Event) {
  dialogOpener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  recoveryDialog.value?.showModal()
  await customElements.whenDefined('gcds-button')
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (recoveryDialog.value?.open) recoveryCancel.value?.focus()
}
async function closeRecovery() { recoveryDialog.value?.close(); await restoreDialogFocus() }
async function recover() {
  store.recover()
  await closeRecovery()
  load()
  if (!record.value) { await navigateTo(localePath('/forms')); return }
  await announce('recovered')
}
watch([formId, demo.resetGeneration], load, { immediate: true })
watch(dirty, next => demo.setDirty(next), { immediate: true })
onBeforeUnmount(() => demo.setDirty(false))
</script>

<template>
  <article class="forms-workspace">
    <NuxtLink class="back-link" :to="localePath('/forms')">{{ copy.allForms }}</NuxtLink>
    <template v-if="record && working">
      <h1>{{ (previewRevision?.definition.title[locale] ?? working.title[locale]) || copy.title }}</h1>
      <p class="metadata">{{ record.id }} · <template v-if="previewRevision">{{ copy.version }} {{ previewRevision.number }} · {{ dateLabel(previewRevision.publishedAt) }}</template><template v-else>{{ copy.draftSave }} {{ record.draft.sequence }} · {{ copy.versions }}: {{ record.published.length }}</template></p>
      <gcds-notice v-if="store.storageStatus.value === 'temporary'" notice-role="warning" :notice-title="copy.temporaryTitle" notice-title-tag="h2" :lang="locale" role="status"><p>{{ copy.temporaryBody }}</p></gcds-notice>
      <gcds-notice v-if="store.storageStatus.value === 'recovery'" notice-role="warning" :notice-title="copy.recoveryTitle" notice-title-tag="h2" :lang="locale" role="status"><p>{{ copy.recoveryBody }}</p><gcds-button type="button" button-role="secondary" @click="openRecovery">{{ copy.recover }}</gcds-button></gcds-notice>
      <div v-if="feedback" ref="feedbackElement" tabindex="-1" role="status" aria-live="polite" class="feedback"><gcds-notice :notice-role="feedbackRole" :notice-title="feedbackTitle" notice-title-tag="h2" :lang="locale"><p>{{ feedbackText }}</p></gcds-notice></div>
      <div class="actions"><gcds-button type="button" :button-role="mode === 'configure' ? 'primary' : 'secondary'" @click="configure">{{ copy.configure }}</gcds-button><gcds-button type="button" :button-role="mode === 'preview' && preview?.revisionNumber === null ? 'primary' : 'secondary'" @click="openPreview()">{{ copy.preview }}</gcds-button><gcds-button v-if="dirty" type="button" button-role="secondary" @click="discard">{{ copy.discard }}</gcds-button></div>
      <details v-if="record.published.length" class="history"><summary>{{ copy.versions }}</summary><p>{{ copy.historyHint }}</p><ul><li v-for="revision in record.published" :key="revision.number"><gcds-button type="button" button-role="secondary" size="small" @click="openPreview(revision)">{{ copy.viewVersion }} {{ revision.number }}</gcds-button> · {{ dateLabel(revision.publishedAt) }}</li></ul></details>
      <FormEditor v-show="mode === 'configure'" :key="`${record.id}:${editorGeneration}`" ref="editor" :definition="working" :next-question-sequence="nextQuestionSequence" :issues="issues" :can-publish="record.published.length < maximumPublishedRevisions" @update:definition="updateDefinition" @update:next-question-sequence="nextQuestionSequence = $event" @save="save" @preview="openPreview()" @publish="openPublish" />
      <gcds-select v-if="mode === 'preview'" class="preview-language" select-id="forms-preview-language" name="forms-preview-language" :label="copy.previewLanguage" :hint="copy.previewLanguageHint" :value="previewLanguage" :lang="locale" validate-on="other" @gcdsChange="changePreviewLanguage"><option value="en">{{ copy.previewEnglish }}</option><option value="fr">{{ copy.previewFrench }}</option></gcds-select>
      <FormPreview v-if="preview" v-show="mode === 'preview'" :key="preview.identity" :definition="preview.definition" :revision-number="preview.revisionNumber" :language="previewLanguage" />
      <p class="metadata">{{ copy.noSync }}</p>
      <dialog ref="publishDialog" aria-labelledby="forms-publish-title" aria-describedby="forms-publish-description" @cancel.prevent="closePublish"><h2 id="forms-publish-title">{{ copy.publishTitle }}</h2><p><strong>{{ working.title[locale] }}</strong> · {{ record.id }} · {{ copy.version }} {{ record.published.length + 1 }}</p><p id="forms-publish-description">{{ copy.publishBody }}</p><div class="actions"><gcds-button ref="publishCancel" type="button" button-role="secondary" autofocus @click="closePublish">{{ copy.cancel }}</gcds-button><gcds-button type="button" :disabled="record.published.length >= maximumPublishedRevisions" @click="publish">{{ copy.publish }}</gcds-button></div></dialog>
      <dialog ref="recoveryDialog" aria-labelledby="forms-recovery-title" aria-describedby="forms-recovery-description" @cancel.prevent="closeRecovery"><h2 id="forms-recovery-title">{{ copy.recover }}?</h2><p id="forms-recovery-description">{{ copy.recoveryConfirm }}</p><div class="actions"><gcds-button ref="recoveryCancel" type="button" button-role="secondary" autofocus @click="closeRecovery">{{ copy.cancel }}</gcds-button><gcds-button type="button" button-role="danger" @click="recover">{{ copy.recover }}</gcds-button></div></dialog>
    </template>
    <template v-else><h1>{{ copy.missing }}</h1><p>{{ copy.missingBody }}</p></template>
  </article>
</template>

<style scoped>
h1, .metadata { overflow-wrap: anywhere; }
p { max-inline-size: var(--gcds-text-character-limit, 65ch); }
.metadata { color: #555; }
.back-link { display: inline-flex; align-items: center; min-height: 44px; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; margin-block: 1.5rem; }
.history { margin-block: 1.5rem; }
summary { cursor: pointer; min-height: 44px; padding-block: .5rem; text-decoration: underline; color: #284162; }
.history li { margin-block: .75rem; }
.feedback { margin-block: 1.5rem; }
.preview-language { display: block; max-inline-size: 28rem; margin-block: 1.5rem; }
dialog { border: 0; max-width: min(42rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); overflow: auto; padding: 2rem; color: #333; }
dialog::backdrop { background: rgb(0 0 0 / .45); }
dialog h2 { font: var(--gcds-heading-h3-desktop); }
summary:focus-visible { outline: 3px solid #0535d2; outline-offset: 3px; }
@media (width < 44em) { dialog { padding: 1.25rem; } dialog h2 { font: var(--gcds-heading-h3-mobile); } }
</style>

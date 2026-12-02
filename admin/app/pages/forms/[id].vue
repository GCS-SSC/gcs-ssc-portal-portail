<script setup lang="ts">
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { exportDefinitionJson, importDefinitionJson, maximumDefinitionFileBytes } from '@gcs-ssc-portal-portail/forms'
import { financialSourceFor } from '../../data/forms'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, watch } from 'vue'
import { maximumPublishedRevisions, validateDefinition } from '../../domain/forms'
import type { DefinitionIssue, FormAssociation, FormRecord, PublishedRevision } from '../../domain/forms'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { agencyAccessCopy } from '../../locales/common'
import { formsCopy, formScopeCopy } from '../../locales/forms'
import { DesignerSelect } from '@gcs-ssc-portal-portail/forms/components'
import FormEditor from '../../components/forms/FormEditor.vue'
import { FormPreview } from '@gcs-ssc-portal-portail/forms/components'

const route = useRoute()
const { locale, localePath } = useLocale()
const demo = useAdminDemo()
const store = useForms()
const { actorId, activeAgency, agencyEditors } = useAdminTenancy()
const access = computed(() => agencyAccessCopy[locale.value])
const scope = computed(() => formScopeCopy[locale.value])
const copy = computed(() => formsCopy[locale.value])
const formId = computed(() => typeof route.params.id === 'string' ? readRouteId('form', route.params.id) : '')
const record = computed(() => store.forms.value.find(item => item.id === formId.value))
const opportunity = computed(() => store.opportunities.value.find(item => item.id === record.value?.opportunityId))
const section = computed(() => store.sections.value.find(item => item.id === record.value?.sectionId))
const stream = computed(() => store.streams.value.find(item => item.id === section.value?.streamId))
const formsPath = computed(() => localePath(opportunity.value ? `/forms?opportunity=${encodeURIComponent(opportunity.value.id)}`
  : stream.value && section.value ? `/forms?stream=${encodeURIComponent(stream.value.id)}&section=${encodeURIComponent(section.value.id)}` : '/forms'))
const canEdit = computed(() => !!record.value && store.canEdit(record.value))
const activeEditor = computed(() => record.value ? store.activeEditor(record.value) : undefined)
const isCollaborator = computed(() => !!record.value && store.isCollaborator(record.value))
const transfer = ref('')
const transferStatus = ref('')
const importStatus = ref('')
const t = (en: string, fr: string) => locale.value === 'en' ? en : fr

function setEditor(editorId?: string) {
  const current = record.value
  if (!current || dirty.value && editorId !== actorId.value) return
  const available = agencyEditors.value.map(member => member.id)
  const collaborators = [...new Set([actorId.value, ...(current.collaboration?.collaborators ?? [])])]
    .filter(id => available.includes(id))
  if (editorId && available.includes(editorId) && !collaborators.includes(editorId)) collaborators.push(editorId)
  if (store.setCollaboration(current, { collaborators, ...(editorId ? { editorId } : {}) })) {
    transfer.value = ''
    transferStatus.value = t('Simulated access saved.', 'Accès simulé enregistré.')
    if (canEdit.value) void configure()
    else if (working.value) void openPreview()
  }
}
function exportDefinition() {
  if (!working.value) return
  const valid = exportDefinitionJson(working.value, financialSourceFor(store.agencyId.value ?? '801'))
  if (valid.kind === 'invalid') { void invalid(valid.issues); return }
  const url = URL.createObjectURL(new Blob([valid.json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${formId.value}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function importDefinition(event: Event) {
  const input = event.target
  const current = record.value
  const actor = actorId.value
  if (!(input instanceof HTMLInputElement) || !input.files?.[0] || !current || !canEdit.value) return
  const file = input.files[0]
  input.value = ''
  importStatus.value = ''
  const association: FormAssociation | undefined = current.opportunityId ? { opportunityId: current.opportunityId }
    : current.sectionId ? { sectionId: current.sectionId } : undefined
  if (!association) return
  let text: string
  try {
    if (file.size > maximumDefinitionFileBytes) throw new RangeError()
    text = await file.text()
  } catch {
    importStatus.value = t('Choose a JSON form definition under 1 MiB.', 'Choisissez une définition de formulaire JSON de moins de 1 Mio.')
    return
  }
  if (current !== record.value || actor !== actorId.value || !canEdit.value) return
  const validation = importDefinitionJson(text, financialSourceFor(store.agencyId.value ?? '801'))
  if (validation.kind === 'file-error') {
    importStatus.value = t('Choose a JSON form definition under 1 MiB.', 'Choisissez une définition de formulaire JSON de moins de 1 Mio.')
    return
  }
  if (validation.kind === 'invalid') {
    importStatus.value = t('The JSON form definition is invalid for this agency.', 'La définition JSON du formulaire est invalide pour cette organisation.')
    return
  }
  if (!await demo.requestDiscard() || current !== record.value || actor !== actorId.value || !canEdit.value) return
  const imported = store.create(association, validation.definition)
  if (imported) {
    demo.setDirty(false)
    await navigateTo(localePath(`/forms/${imported.id}`))
  } else importStatus.value = t('The draft could not be imported. Check the form catalogue limit.', 'Le brouillon n’a pas pu être importé. Vérifiez la limite du catalogue.')
}

let workingRecord: FormRecord | undefined
let workingActor: string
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
  workingRecord = toRaw(recordValue)
  workingActor = actorId.value
  working.value = structuredClone(toRaw(recordValue.draft.definition))
  nextQuestionSequence.value = recordValue.nextQuestionSequence
  baseline.value = currentIdentity.value
  issues.value = []
}
function load() {
  publishDialog.value?.close()
  recoveryDialog.value?.close()
  const current = record.value
  dialogOpener = null
  workingRecord = undefined
  working.value = null
  preview.value = null
  previewLanguage.value = locale.value
  mode.value = 'configure'
  transfer.value = ''
  transferStatus.value = ''
  importStatus.value = ''
  feedback.value = null
  issues.value = []
  editorGeneration.value++
  if (current) {
    restore(current)
    if (!canEdit.value) void openPreview()
  }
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
  if (!canEdit.value || !record.value || !working.value || workingRecord !== toRaw(record.value) || workingActor !== actorId.value) return
  const result = store.save({ record: record.value, definition: working.value, nextQuestionSequence: nextQuestionSequence.value })
  if (!result) return
  if (result.kind === 'invalid') { await invalid(result.issues); return }
  restore(result.record)
  await announce('saved')
}
async function openPreview(revision?: PublishedRevision) {
  if (!working.value) return
  const validation = validateDefinition(revision?.definition ?? working.value, store.agencyId.value ?? undefined)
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
  const current = record.value
  const actor = actorId.value
  if (!current || !await demo.requestDiscard() || current !== record.value || actor !== actorId.value) return
  restore(current)
  preview.value = null
  editorGeneration.value++
  await announce('discarded')
}
async function openPublish(event: Event) {
  if (!working.value) return
  const validation = validateDefinition(working.value, store.agencyId.value ?? undefined)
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
  if (!canEdit.value || !record.value || !working.value || workingRecord !== toRaw(record.value) || workingActor !== actorId.value) return
  const result = store.publish({ record: record.value, definition: working.value, nextQuestionSequence: nextQuestionSequence.value })
  const actor = actorId.value
  const identity = editorGeneration.value
  await closePublish()
  if (!result || actor !== actorId.value || identity !== editorGeneration.value) return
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
  const actor = actorId.value
  const identity = editorGeneration.value
  store.recover()
  await closeRecovery()
  if (actor !== actorId.value || identity !== editorGeneration.value) return
  load()
  if (!record.value) { await navigateTo(localePath('/forms')); return }
  await announce('recovered')
}
watch([formId, actorId, store.agencyId, demo.resetGeneration], load, { immediate: true })
watch(dirty, next => demo.setDirty(next), { immediate: true })
onBeforeUnmount(() => demo.setDirty(false))
</script>

<template>
  <article class="forms-workspace">
    <template v-if="!store.agencyId.value">
      <DemoPageHeading :title="access.heading" />
      <p>{{ access.guidance }}</p>
      <NuxtLink class="back-link" :to="localePath('/workspace')">{{ access.workspace }}</NuxtLink>
    </template>
    <template v-else>
    <NuxtLink class="back-link" :to="formsPath">{{ opportunity ? scope.opportunityForms : stream ? scope.sectionForms : copy.allForms }}</NuxtLink>
    <template v-if="record && working && workingActor === actorId">
      <DemoPageHeading :title="(previewRevision?.definition.title[locale] ?? working.title[locale]) || copy.title" />
      <p>{{ activeAgency?.name }} · {{ record.opportunityId ? opportunity?.title[locale] ?? scope.unavailableTitle : section?.name[locale] }}</p>
      <p class="metadata">{{ displayRecordId('form', record.id) }} · <template v-if="previewRevision">{{ copy.version }} {{ previewRevision.number }} · {{ dateLabel(previewRevision.publishedAt) }}</template><template v-else>{{ copy.draftSave }} {{ record.draft.sequence }} · {{ copy.versions }}: {{ record.published.length }}</template></p>
      <gcds-notice v-if="store.storageStatus.value === 'temporary'" notice-role="warning" :notice-title="copy.temporaryTitle" notice-title-tag="h2" :lang="locale" role="status"><p>{{ copy.temporaryBody }}</p></gcds-notice>
      <gcds-notice v-if="store.storageStatus.value === 'recovery'" notice-role="warning" :notice-title="copy.recoveryTitle" notice-title-tag="h2" :lang="locale" role="status"><p>{{ copy.recoveryBody }}</p><gcds-button type="button" button-role="secondary" @click="openRecovery">{{ copy.recover }}</gcds-button></gcds-notice>
      <div v-if="feedback" ref="feedbackElement" tabindex="-1" role="status" aria-live="polite" class="feedback"><gcds-notice :notice-role="feedbackRole" :notice-title="feedbackTitle" notice-title-tag="h2" :lang="locale"><p>{{ feedbackText }}</p></gcds-notice></div>
      <div class="actions"><gcds-button v-if="canEdit" type="button" :button-role="mode === 'configure' ? 'primary' : 'secondary'" @click="configure">{{ copy.configure }}</gcds-button><gcds-button type="button" :button-role="mode === 'preview' && preview?.revisionNumber === null ? 'primary' : 'secondary'" @click="openPreview()">{{ copy.preview }}</gcds-button><gcds-button v-if="dirty" type="button" button-role="secondary" @click="discard">{{ copy.discard }}</gcds-button></div>
      <details class="history">
        <summary>{{ t('Form file and editing access', 'Fichier du formulaire et accès à la modification') }}</summary>
        <div class="actions">
          <gcds-button type="button" button-role="secondary" @click="exportDefinition">{{ t('Export definition as JSON', 'Exporter la définition en JSON') }}</gcds-button>
          <label v-if="canEdit">{{ t('Import JSON as a new draft', 'Importer un fichier JSON comme nouveau brouillon') }} <input type="file" accept=".json,application/json" @change="importDefinition"></label>
        </div>
        <p v-if="importStatus" role="status">{{ importStatus }}</p>
        <p>{{ activeEditor ? t(`Active demo editor: ${activeEditor.name}`, `Personne responsable de la modification simulée : ${activeEditor.name}`) : t('No active editor assigned.', 'Aucune personne responsable de la modification.') }}</p>
        <p v-if="!canEdit">{{ t('Read-only preview. A collaborator must hold editing access to make changes.', 'Aperçu en lecture seule. Une personne doit détenir l’accès de modification pour apporter des changements.') }}</p>
        <template v-if="!activeEditor && isCollaborator">
          <gcds-button type="button" button-role="secondary" @click="setEditor(actorId)">{{ t('Take editing access', 'Prendre l’accès de modification') }}</gcds-button>
        </template>
        <template v-if="canEdit">
          <DesignerSelect id="forms-editing-colleague" :locale="locale" :label="t('Colleague to share editing with', 'Collègue avec qui partager la modification')" :value="transfer"
            :options="[{ value: '', label: t('Choose a colleague', 'Choisissez un collègue') }, ...agencyEditors.filter(item => item.id !== actorId).map(item => ({ value: item.id, label: item.name }))]"
            @change="transfer = $event" />
          <gcds-button type="button" button-role="secondary" :disabled="!transfer || dirty" @click="setEditor(transfer)">{{ t('Hand off editing', 'Transférer la modification') }}</gcds-button>
          <gcds-button v-if="activeEditor" type="button" button-role="secondary" :disabled="dirty" @click="setEditor()">{{ t('Release editing access', 'Libérer l’accès de modification') }}</gcds-button>
          <p v-if="dirty">{{ t('Save or discard changes before handing off editing.', 'Enregistrez ou abandonnez les changements avant de transférer la modification.') }}</p>
        </template>
        <p v-if="transferStatus" role="status">{{ transferStatus }}</p>
      </details>
      <details v-if="record.published.length" class="history"><summary>{{ copy.versions }}</summary><p>{{ copy.historyHint }}</p><ul><li v-for="revision in record.published" :key="revision.number"><gcds-button type="button" button-role="secondary" size="small" @click="openPreview(revision)">{{ copy.viewVersion }} {{ revision.number }}</gcds-button> · {{ dateLabel(revision.publishedAt) }}</li></ul></details>
      <FormEditor v-if="canEdit" v-show="mode === 'configure'" :key="`${record.id}:${editorGeneration}`" ref="editor" :agency-id="store.agencyId.value" :definition="working" :next-question-sequence="nextQuestionSequence" :issues="issues" :can-publish="record.published.length < maximumPublishedRevisions" @update:definition="updateDefinition" @update:next-question-sequence="nextQuestionSequence = $event" @save="save" @preview="openPreview()" @publish="openPublish" />
      <gcds-select v-if="mode === 'preview'" class="preview-language" select-id="forms-preview-language" name="forms-preview-language" :label="copy.previewLanguage" :hint="copy.previewLanguageHint" :value="previewLanguage" :lang="locale" validate-on="other" @gcdsChange="changePreviewLanguage"><option value="en">{{ copy.previewEnglish }}</option><option value="fr">{{ copy.previewFrench }}</option></gcds-select>
      <FormPreview v-if="preview" v-show="mode === 'preview'" :key="preview.identity" :definition="preview.definition" :revision-number="preview.revisionNumber" :language="previewLanguage" />
      <p class="metadata">{{ copy.noSync }}</p>
      <dialog ref="publishDialog" aria-labelledby="forms-publish-title" aria-describedby="forms-publish-description" @cancel.prevent="closePublish"><h2 id="forms-publish-title">{{ copy.publishTitle }}</h2><p><strong>{{ working.title[locale] }}</strong> · {{ displayRecordId('form', record.id) }} · {{ copy.version }} {{ record.published.length + 1 }}</p><p id="forms-publish-description">{{ copy.publishBody }}</p><div class="actions"><gcds-button ref="publishCancel" type="button" button-role="secondary" autofocus @click="closePublish">{{ copy.cancel }}</gcds-button><gcds-button type="button" :disabled="record.published.length >= maximumPublishedRevisions" @click="publish">{{ copy.publish }}</gcds-button></div></dialog>
      <dialog ref="recoveryDialog" aria-labelledby="forms-recovery-title" aria-describedby="forms-recovery-description" @cancel.prevent="closeRecovery"><h2 id="forms-recovery-title">{{ copy.recover }}?</h2><p id="forms-recovery-description">{{ copy.recoveryConfirm }}</p><div class="actions"><gcds-button ref="recoveryCancel" type="button" button-role="secondary" autofocus @click="closeRecovery">{{ copy.cancel }}</gcds-button><gcds-button type="button" button-role="danger" @click="recover">{{ copy.recover }}</gcds-button></div></dialog>
    </template>
    <template v-else><DemoPageHeading :title="copy.missing" /><p>{{ copy.missingBody }}</p></template>
    </template>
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

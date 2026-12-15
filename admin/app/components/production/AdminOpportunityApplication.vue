<script setup lang="ts">
import { z } from 'zod'
import { createFormDefinition } from '@gcs-ssc-portal-portail/forms'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { displayRecordId } from 'portal-portail-record-ids'
import { agencyBusinessPath, productionId, productionRevision } from '~/domain/production'
import type { AgencyRecords, sharedOpportunity } from '~/domain/production'
import { applicationSetup, type ApplicationSetup, type ApplicationSetupCommand } from '~/domain/applicationSetup'
import type { ApplicationPreviewOrigin } from '~/domain/opportunityNavigation'
import type { PauseTarget } from '~/domain/applicationBuilder'
import { applicationDirty, committedQuestionnaire, questionnaireReady, applicationIntake, previewAvailable, resolveQuestionnaires, selectQuestionnaire, workingQuestionnaire } from '~/domain/applicationBuilder'
import { useOpportunityClock } from '../../../../shared/useOpportunityClock'
import { useApplicationDiscard } from '~/composables/useApplicationDiscard'
import { listingCopy } from '~/locales/opportunityListing'
import { applicationBuilderCopy } from '~/locales/applicationBuilder'
import { applicationPreviewCopy } from '~/locales/applicationPreview'
import type { SectionAction } from '~/domain/applicationSections'
import AdminFormBuilder from './AdminFormBuilder.vue'
import AdminApplicationPreview from './AdminApplicationPreview.vue'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{
  agencyId: string
  opportunity: z.infer<typeof sharedOpportunity>
  writable: boolean
  records: AgencyRecords
  setup: ApplicationSetup
  preview: boolean
  previewOrigin: ApplicationPreviewOrigin
}>()
const emit = defineEmits<{
  refresh: []
  navigate: [section: 'overview' | 'listing' | 'application' | 'submissions' | 'preview' | 'publish', task?: string]
}>()
const { locale } = useLocale()
const c = computed(() => applicationBuilderCopy[locale.value])
const p = computed(() => applicationPreviewCopy[locale.value])
const { busy, failure, staleBudget, run } = useAdminAction()
const path = computed(() => agencyBusinessPath(props.agencyId) + '/opportunities/' + props.opportunity.id + '/application')
const editable = computed(() => props.writable && !props.setup.published)
const panel = ref<'builder' | 'eligibility' | 'checks' | 'review' | 'create' | 'editor'>('builder')
const heading = useTemplateRef<HTMLElement>('heading')
const pauseDialog = useTemplateRef<HTMLDialogElement>('pauseDialog')
const target = shallowRef<PauseTarget>()
const yes = ref(false)
const checked = ref(false)
const selected = ref('')
const title = reactive({ en: '', fr: '' })
const languages = ['en', 'fr'] as const
const editor = shallowRef<z.infer<typeof workingQuestionnaire>>()
const working = computed(() => props.setup.workingDefinition)
const formName = computed(() => workingQuestionnaire.shape.definition.shape.title.safeParse(title))
const pending = shallowRef<ApplicationSetup['forms'][number]>()
const savedRevision = ref<number>()
const pins = computed(() => props.setup.forms)
const recovery = computed(() => pending.value ?? (working.value && committedQuestionnaire(working.value, pins.value, props.records.workingSuccessor)))
function firstSection(index: number) {
  return 3 + resolved.value.slice(0, index < 0 ? pins.value.length : index).reduce((total, form) => total + (form?.definition.pages.length ?? 0), 0)
}
const sections = useTemplateRef<InstanceType<typeof AdminFormBuilder>>('sections')
const discardCopy = computed(() => listingCopy[locale.value])
const dirty = computed(() => applicationDirty({
  selected: selected.value, creating: panel.value === 'create', title,
  newForm: panel.value === 'editor' && !working.value && !pins.value.some(pin => pin.formId === editor.value?.formId),
  sections: panel.value === 'editor' && !!sections.value?.dirty,
  checksChanged: panel.value === 'checks' && checked.value !== props.setup.acknowledged,
}))
const { guard, resolveDiscard } = useApplicationDiscard(dirty, busy)
let opener = ''
async function changePanel(next: typeof panel.value, source = '') {
  if (!await guard()) return
  selected.value = title.en = title.fr = ''
  show(next)
  if (next !== 'builder') opener = source
  else if (opener) {
    await nextTick()
    document.getElementById(opener)?.shadowRoot?.querySelector('button')?.focus()
  }
}
async function reload() {
  if (await guard()) {
    selected.value = title.en = title.fr = ''
    show('builder')
    emit('refresh')
  }
}
const resolved = computed(() => resolveQuestionnaires(pins.value, props.records))
const forms = computed(() => resolved.value.filter(form => form !== undefined))
const available = computed(() => props.records.forms.filter(form =>
  !pins.value.some(pin => pin.formId === form.formId) && questionnaireReady(form.definition)))
const source = computed(() => props.opportunity.context.information?.eligibility)
const criteria = computed(() => props.setup.published ? props.setup.eligibility : source.value)
const changed = computed(() => languages.some(lang => criteria.value?.[lang] !== source.value?.[lang]))
const previewOpportunity = computed(() => ({
  ...props.opportunity, context: { ...props.opportunity.context,
    information: { ...props.opportunity.context.information, eligibility: criteria.value } },
}))
const complete = computed(() => previewAvailable(props.setup, resolved.value))
const ready = computed(() => complete.value && criteria.value && props.setup.acknowledged)
const now = useOpportunityClock(() => props.records.publications.map(entry => entry.payload))
const intake = computed(() => applicationIntake(props.records, props.opportunity.id, props.setup.revision, now.value))
const status = computed(() => {
  const state = intake.value.status
  if (state === 'accepting') return c.value.live
  if (state === 'unpublished') return c.value.published
  return c.value[state]
})
function closePreview() {
  emit('navigate', props.previewOrigin, props.previewOrigin === 'listing' ? 'preview' : undefined)
}
const organizationNames = computed(() => {
  const directory = props.records.organizations
  const matches = Map.groupBy(directory, item => item.name)
  return new Map(directory.map(({ id, name }) => [
    id, matches.get(name)?.length === 1 ? name : name + ' · ' + displayRecordId('organization', id),
  ]))
})
function organization({ organizationId }: PauseTarget) {
  return organizationNames.value.get(organizationId) ?? displayRecordId('organization', organizationId)
}
function show(next: typeof panel.value, revision?: number) {
  panel.value = next
  checked.value = props.setup.acknowledged
  savedRevision.value = revision
  failure.value = undefined
  void nextTick(() => heading.value?.focus())
}
watch([path, () => props.opportunity.revision, () => props.setup.revision, () => props.preview], (
  [url, context, revision, preview], [previousUrl, previousContext, , previousPreview],
) => {
  const sameRecord = url === previousUrl && context === previousContext && preview === previousPreview
  pauseDialog.value?.close()
  target.value = undefined
  pending.value = undefined
  selected.value = ''
  editor.value = undefined
  title.en = title.fr = ''
  show('builder', sameRecord && revision === savedRevision.value ? revision : undefined)
})
async function openEditor(value: z.infer<typeof workingQuestionnaire>, action?: SectionAction) {
  if (!editable.value || !await guard()) return
  selected.value = ''
  const section = action?.kind === 'edit' ? action.page : action?.kind === 'move' ? value.definition.pages[action.index] : undefined
  opener = 'outline-' + value.formId + (!action ? '-settings' : section ? '-edit-section-' + section.id : '-add-section')
  editor.value = workingQuestionnaire.parse({ formId: value.formId, definition: value.definition })
  show('editor')
  await nextTick()
  if (action) sections.value?.enter(action)
  else document.getElementById('forms-mode-heading')?.focus()
}
async function create() {
  const name = formName.value
  if (!name.success) return
  const original = props.setup
  const formId = await run(() => allocateAdminRecordId(props.agencyId))
  if (!formId || original !== props.setup) return
  editor.value = workingQuestionnaire.parse({ formId, definition: { ...createFormDefinition(), title: name.data, questions: [], pages: [] } })
  show('editor')
}
function move(index: number, offset: number) {
  const next = [...pins.value]
  const [item] = next.splice(index, 1)
  if (!item || index + offset < 0 || index + offset > next.length) return
  next.splice(index + offset, 0, item)
  return persist({ forms: next })
}
function add() {
  const form = available.value.find(item => item.formId === selected.value)
  if (form) return persist({ forms: [...pins.value, { formId: form.formId, revision: form.revision }] })
}
function saveWorking(definition: SurveyDefinition) {
  if (!editor.value) return
  const draft = { formId: editor.value.formId, definition }
  return persist({ workingDefinition: draft })
}
async function commit() {
  const draft = working.value
  if (!editable.value || !draft || !questionnaireReady(draft.definition) || busy.value) return
  const agency = props.agencyId
  const original = props.setup
  const expectedRevision = pins.value.find(pin => pin.formId === draft.formId)?.revision ?? 0
  const pin = await run(async () => {
    const id = draft.formId
    return adminRequest(agencyBusinessPath(agency) + '/forms/' + id, z.object({ formId: productionId, revision: productionRevision }),
      { method: 'PUT', body: { expectedRevision, definition: draft.definition } })
  }, draft.definition)
  if (!pin && props.setup === original) heading.value?.focus()
  if (!pin || props.setup !== original) return
  pending.value = pin
  await attach()
}
function attach() {
  if (recovery.value) return persist({ forms: selectQuestionnaire(pins.value, recovery.value), workingDefinition: undefined })
}
type Changes = Partial<Pick<ApplicationSetupCommand, 'forms' | 'acknowledged' | 'workingDefinition' | 'organizationId' | 'publicationId'>>
async function persist(changes: Changes, action: ApplicationSetupCommand['action'] = 'save') {
  if (busy.value || !props.writable || props.setup.published !== (action === 'unpublish')) return
  if (action === 'publish' && (panel.value !== 'review' || !ready.value)) return
  if (action === 'unpublish' && intake.value.status !== 'unpublished'
    && (!yes.value || !target.value || target.value.publicationId !== changes.publicationId
      || target.value.organizationId !== changes.organizationId)) return
  if (selected.value && !changes.forms?.some(pin => pin.formId === selected.value) && !await guard()) return
  const url = path.value
  const body: ApplicationSetupCommand = {
    action, expectedRevision: props.setup.revision, contextRevision: props.opportunity.revision,
    forms: pins.value, acknowledged: props.setup.acknowledged, workingDefinition: props.setup.workingDefinition, ...changes,
  }
  savedRevision.value = undefined
  const result = await run(() => adminRequest(url, applicationSetup, {
    method: 'PUT', body, timeout: action === 'unpublish' ? 10_000 : undefined,
  }), body.workingDefinition?.definition)
  if (url !== path.value || props.preview || body.contextRevision !== props.opportunity.revision || body.expectedRevision !== props.setup.revision) return
  pauseDialog.value?.close()
  if (result) {
    pending.value = undefined
    selected.value = ''
    show('builder', result.revision)
    emit('refresh')
  } else if (action === 'unpublish' && (failure.value === 'unavailable' || failure.value === 'conflict')) {
    emit('refresh')
  }
  await nextTick()
  heading.value?.focus()
}
function requestPause(entry: PauseTarget) {
  target.value = entry
  yes.value = false
  pauseDialog.value?.showModal()
}
function dismissPause() {
  if (busy.value) return
  yes.value = false
  pauseDialog.value?.close()
}
function isChecked(event: Event) {
  return event instanceof CustomEvent && Array.isArray(event.detail) && event.detail.includes('yes')
}
</script>

<template>
  <h2 ref="heading" tabindex="-1">{{ panel === 'review' ? c.review : c.title }}</h2>
  <AdminRequestError :code="failure" :stale-budget="staleBudget" />
  <gcds-button v-if="failure && !staleBudget" :lang="locale" button-role="secondary" @gcdsClick="reload">{{ c.reload }}</gcds-button>
  <p v-if="savedRevision === setup.revision" role="status">{{ c.saved }}</p>
  <div :inert="busy" :aria-busy="busy" :class="{ outline: panel === 'builder' && !preview }">
    <template v-if="preview">
      <AdminApplicationPreview v-if="complete" :opportunity="previewOpportunity" :application-revision="setup.revision"
        :forms="forms" :origin="previewOrigin" @close="closePreview" />
      <template v-else>
        <p>{{ c.ready }}</p>
        <gcds-button :lang="locale" @gcdsClick="closePreview">{{ previewOrigin === 'application' ? c.back : p.close[previewOrigin] }}</gcds-button>
      </template>
    </template>
    <template v-else-if="recovery && editable">
      <h3 v-if="working">{{ working.definition.title[locale] }} <span>· {{ displayRecordId('form', recovery.formId) }} · {{ p.revision }} {{ recovery.revision }}</span></h3>
      <gcds-button :lang="locale" @gcdsClick="attach">{{ c.retry }}</gcds-button>
    </template>
    <template v-else-if="panel === 'editor' && editor">
      <h3>{{ editor.definition.title[locale] }}</h3>
      <gcds-button v-if="!editable" :lang="locale" button-role="secondary" @gcdsClick="changePanel('builder')">{{ c.back }}</gcds-button>
      <AdminFormBuilder :agency-id="agencyId" ref="sections" :start="firstSection(pins.findIndex(pin => pin.formId === editor?.formId))" :guard="guard" :definition="editor.definition" :writable="editable" @save="saveWorking" @cancel="changePanel('builder')" />
    </template>
    <form v-else-if="panel === 'create'" novalidate @submit.prevent.stop="create">
      <gcds-input v-for="lang in languages" :key="lang" :input-id="'application-title-' + lang" :name="'title-' + lang"
        :label="c[lang]" :lang="locale" :value="title[lang]" required :maxlength="200" validate-on="other" @gcdsInput="title[lang] = adminInput($event)" />
      <div class="dialog-actions">
        <gcds-button type="submit" :lang="locale" :disabled="!formName.success">{{ c.create }}</gcds-button>
        <gcds-button type="button" :lang="locale" button-role="secondary" @gcdsClick="changePanel('builder')">{{ c.cancel }}</gcds-button>
      </div>
    </form>
    <template v-else>
      <p v-if="setup.updatedAt">{{ c.edited }} {{ new Date(setup.updatedAt).toLocaleString(locale) }}</p>
      <p v-if="setup.published">{{ status }}</p>
      <p v-if="changed" role="alert">{{ c.changed }}</p>
      <section v-if="panel !== 'checks'" class="standard">
        <h3>1. {{ p.eligibility }}</h3>
        <p>{{ criteria ? c.complete : c.pending }}</p>
        <gcds-button v-if="panel === 'builder' && criteria" size="small" :lang="locale" button-role="secondary" id="open-eligibility" @gcdsClick="changePanel('eligibility', 'open-eligibility')">{{ c.view }}</gcds-button>
        <template v-else-if="criteria">
          <p v-for="lang in languages" :key="lang" :lang="lang" class="criteria">{{ criteria[lang] }}</p>
        </template>
        <p v-else>{{ p.missing }}</p>
        <gcds-button v-if="writable && (panel === 'eligibility' || !criteria && panel === 'builder')" :lang="locale" button-role="secondary" @gcdsClick="emit('navigate', 'listing', 'eligibility')">{{ c.change }}</gcds-button>
      </section>
      <section v-if="panel !== 'eligibility'" class="standard">
        <h3>2. {{ p.checks }}</h3>
        <p>{{ setup.acknowledged ? c.complete : c.pending }}</p>
        <gcds-button v-if="panel === 'builder'" size="small" :lang="locale" button-role="secondary" id="open-checks" @gcdsClick="changePanel('checks', 'open-checks')">{{ c.view }}</gcds-button>
        <template v-else>
          <p>{{ c.reason }}</p>
          <ul>
            <li>{{ p.legalName }}</li><li>{{ p.organizationType }}</li><li>{{ p.registeredAddress }}</li>
            <li>{{ p.confirmed }}</li><li>{{ p.amountCents }}</li><li>{{ p.spendingLocation }}</li>
          </ul>
          <gcds-checkboxes v-if="editable && panel === 'checks'" name="acknowledgement" :lang="locale" :legend="p.checks"
            :options="JSON.stringify([{ id: 'accept-checks', value: 'yes', label: c.acknowledge }])"
            :value.prop="checked ? ['yes'] : []" validate-on="other" @gcdsChange="checked = isChecked($event)" />
        </template>
      </section>
      <div v-if="panel === 'eligibility' || panel === 'checks'" class="dialog-actions">
        <gcds-button v-if="panel === 'checks' && editable" :lang="locale" @gcdsClick="persist({ acknowledged: checked })">{{ c.draft }}</gcds-button>
        <gcds-button :lang="locale" button-role="secondary" @gcdsClick="changePanel('builder')">{{ c.back }}</gcds-button>
      </div>
      <template v-else>
        <p v-if="!pins.length">{{ c.empty }}</p>
        <section v-for="(pin, index) in pins" :key="pin.formId" class="questionnaire">
          <h3>{{ resolved[index]?.definition.title[locale] }} <span>· {{ displayRecordId('form', pin.formId) }} · {{ p.revision }} {{ pin.revision }}</span></h3>
          <p v-if="!resolved[index]" role="alert">{{ c.unavailable }}</p>
          <AdminFormBuilder :agency-id="agencyId" v-else :definition="resolved[index].definition" :start="firstSection(index)" :guard="guard"
            :writable="false" :outline-id="panel === 'builder' && editable && !working ? 'outline-' + pin.formId : undefined"
            @settings="resolved[index] && openEditor(resolved[index])" @select="resolved[index] && openEditor(resolved[index], $event)" />
          <div v-if="panel === 'builder' && editable && !working" class="dialog-actions">
            <gcds-button v-if="pins.length > 1" :lang="locale" button-role="secondary" :disabled="!index" @gcdsClick="move(index, -1)">{{ c.up }}</gcds-button>
            <gcds-button v-if="pins.length > 1" :lang="locale" button-role="secondary" :disabled="index === pins.length - 1" @gcdsClick="move(index, 1)">{{ c.down }}</gcds-button>
            <gcds-button :lang="locale" button-role="secondary" @gcdsClick="persist({ forms: pins.filter(item => item.formId !== pin.formId) })">{{ c.remove }}</gcds-button>
          </div>
        </section>
        <div v-if="panel === 'review'" class="dialog-actions">
          <gcds-button :lang="locale" :disabled="!ready" @gcdsClick="persist({}, 'publish')">{{ c.confirm }}</gcds-button>
          <gcds-button :lang="locale" button-role="secondary" @gcdsClick="changePanel('builder')">{{ c.cancel }}</gcds-button>
        </div>
        <template v-else>
          <section v-if="working" class="questionnaire">
            <h3>{{ c.working }} · {{ working.definition.title[locale] }}</h3>
            <AdminFormBuilder :agency-id="agencyId" :definition="working.definition" :start="firstSection(pins.findIndex(pin => pin.formId === working?.formId))"
              :guard="guard" :writable="false" :outline-id="editable ? 'outline-' + working.formId : undefined" @settings="working && openEditor(working)" @select="working && openEditor(working, $event)" />
            <p v-if="!questionnaireReady(working.definition)">{{ c.invalid }}</p>
            <div class="dialog-actions">
              <gcds-button v-if="editable && questionnaireReady(working.definition)" :lang="locale" @gcdsClick="commit">{{ c.commit }}</gcds-button>
              <gcds-button v-if="editable" :lang="locale" button-role="secondary" @gcdsClick="persist({ workingDefinition: undefined })">{{ c.discard }}</gcds-button>
            </div>
          </section>
          <div v-else-if="editable && pins.length < 12" class="choose">
            <gcds-select v-if="available.length" select-id="application-library" name="application-library" :lang="locale" :label="c.choose"
              :value="selected" validate-on="other" @gcdsChange="selected = adminInput($event); savedRevision = undefined">
              <option value="">{{ c.choose }}</option>
              <option v-for="form in available" :key="form.formId" :value="form.formId">{{ form.definition.title[locale] }} · {{ displayRecordId('form', form.formId) }} · {{ p.revision }} {{ form.revision }}</option>
            </gcds-select>
            <div class="dialog-actions">
              <gcds-button v-if="available.length" :lang="locale" :disabled="!selected" @gcdsClick="add">{{ c.add }}</gcds-button>
              <gcds-button :lang="locale" button-role="secondary" id="open-create" @gcdsClick="changePanel('create', 'open-create')">{{ c.create }}</gcds-button>
            </div>
          </div>
          <p v-else-if="editable">{{ c.limit }}</p>
          <p v-if="editable && !ready" class="guidance">{{ c.ready }}</p>
          <div class="dialog-actions">
            <gcds-button v-if="editable" :lang="locale" :disabled="!ready" id="open-review" @gcdsClick="changePanel('review', 'open-review')">{{ c.review }}</gcds-button>
            <gcds-button v-if="complete" :lang="locale" button-role="secondary" @gcdsClick="emit('navigate', 'preview')">{{ c.preview }}</gcds-button>
            <gcds-button :lang="locale" button-role="secondary" @gcdsClick="emit('navigate', 'listing')">{{ c.listing }}</gcds-button>
          </div>
          <div v-if="setup.published && writable" class="dialog-actions pause-actions">
            <template v-if="intake.unavailablePause">
              <p role="alert">{{ c.pauseUnavailable }}</p>
              <gcds-button v-if="!failure" :lang="locale" button-role="secondary" @gcdsClick="reload">{{ c.reload }}</gcds-button>
            </template>
            <gcds-button v-if="intake.status === 'unpublished'" :lang="locale" button-role="secondary" @gcdsClick="persist({}, 'unpublish')">{{ c.unpublish }}</gcds-button>
            <gcds-button v-for="entry in intake.pauseTargets" :key="entry.publicationId" :lang="locale" button-role="secondary"
              @gcdsClick="requestPause(entry)">{{ entry.retry ? c.retryPause : c.unpublish }} · {{ organization(entry) }}</gcds-button>
          </div>
        </template>
      </template>
    </template>
  </div>
  <dialog ref="discardDialog" aria-labelledby="application-warning" @cancel.prevent="resolveDiscard(false)">
    <h2 id="application-warning">{{ discardCopy.warning }}</h2>
    <div class="dialog-actions">
      <gcds-button :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ discardCopy.stay }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="resolveDiscard(true)">{{ discardCopy.discard }}</gcds-button>
    </div>
  </dialog>
  <dialog ref="pauseDialog" aria-labelledby="pause-title" @cancel.prevent="dismissPause">
    <h2 id="pause-title">{{ target?.retry ? c.retryPause : c.unpublish }} · {{ opportunity.context.title[locale] }}</h2>
    <template v-if="target">
      <p>{{ organization(target) }}</p>
      <p>{{ target.retry ? c.interrupted : c.warning }}</p>
      <gcds-checkboxes :lang="locale" name="pause" :legend="target.retry ? c.finish : c.pause" :options="JSON.stringify([{ id: 'pause-yes', value: 'yes', label: p.yes }])"
        :value.prop="yes ? ['yes'] : []" :disabled="busy" validate-on="other" @gcdsChange="yes = isChecked($event)" />
      <div class="dialog-actions">
        <gcds-button :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="dismissPause">{{ p.no }}</gcds-button>
        <gcds-button :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="dismissPause">{{ c.cancel }}</gcds-button>
        <gcds-button :lang="locale" button-role="danger" :disabled="!yes || busy" @gcdsClick="persist({ organizationId: target.organizationId, publicationId: target.publicationId }, 'unpublish')">{{ c.confirm }}</gcds-button>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
section, .dialog-actions { margin-block: var(--gcds-spacing-300); overflow-wrap: anywhere; }
.pause-actions { margin-block-end: 0; }
.outline { max-width: 65rem; }
.outline .standard { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 1rem; margin: 0; padding: .875rem 1rem; border-bottom: 1px solid var(--gcds-border-default); }
.outline .standard:first-of-type { border-top: 1px solid var(--gcds-border-default); }
.standard :is(h3, p) { margin: 0; }
.outline .standard h3 { font: var(--gcds-font-text); font-weight: 700; }
.outline .standard p, .questionnaire h3 span, .guidance { font: var(--gcds-font-text-small); color: var(--gcds-text-secondary); }
.choose { display: flex; align-items: end; flex-wrap: wrap; gap: 1rem; padding-block: 1.5rem; border-block: 1px solid var(--gcds-border-default); }
.choose gcds-select { flex: 1 1 22rem; min-width: 0; --gcds-select-margin: 0; }
.choose .dialog-actions { margin: 0; }
@media (max-width: 44rem) {
  .outline .standard { grid-template-columns: minmax(0, 1fr) auto; padding-inline: 0; gap: .5rem; }
  .outline .standard h3 { grid-column: 1 / -1; }
}
.criteria { white-space: pre-wrap; }
</style>

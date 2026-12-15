<script setup lang="ts">
import { nanoid } from 'nanoid'
import { maximumFields, nestedGroups } from '@gcs-ssc-portal-portail/forms'
import AdminFormQuestion from './AdminFormQuestion.vue'
import { designerContainers } from '../../../../shared/forms/designer-layout'
import { formsCopy } from '../../../../shared/forms/forms-copy'
import DesignerStructure from '../../../../shared/forms/components/DesignerStructure.vue'
import FormInspector from '../../../../shared/forms/components/FormInspector.vue'
import FormMessages from '../../../../shared/forms/components/FormMessages.vue'
import type { DefinitionIssue, FinancialConfig } from '@gcs-ssc-portal-portail/forms'
import { additionalTypes, addToSection, answerKind, blank, dependency, earlierAnswers, languages, moveQuestion, moveSection, ordered, pageIds, saveQuestion } from '~/domain/applicationSections'
import type { Definition, Page, Question, SectionAction } from '~/domain/applicationSections'
import { builderIssues } from '~/domain/builderValidation'
import { applicationSections } from '~/locales/applicationSections'

const props = defineProps<{
  agencyId: string
  definition: Definition
  start?: number
  outlineId?: string
  writable: boolean
  library?: { agreement: boolean; issues: DefinitionIssue[]; financial?: FinancialConfig }
  guard: (changed: boolean) => boolean | Promise<boolean>
}>()
const emit = defineEmits<{ save: [definition: Definition]; cancel: []; update: [definition: Definition]; preview: []; settings: []; select: [action: SectionAction] }>()
const { locale } = useLocale()
const copy = computed(() => applicationSections[locale.value])
const working = shallowRef(props.definition)
const checkpoint = shallowRef(props.definition)
const active = ref('')
const page = computed(() => working.value.pages.find(item => item.id === active.value))
const title = ref(blank())
const editing = shallowRef<{ question?: Question }>()
const sources = computed(() => earlierAnswers(working.value, active.value, editing.value?.question?.id))
const promptEditor = useTemplateRef<InstanceType<typeof AdminFormQuestion>>('promptEditor')
const titleChanged = computed(() => !!page.value && languages.some(key => title.value[key] !== page.value?.title[key]))
const inspected = shallowRef<Definition>()
const inspectionChanged = computed(() => !!inspected.value && JSON.stringify(inspected.value) !== JSON.stringify(working.value))
const dirty = computed(() => inspectionChanged.value || !!promptEditor.value?.dirty || titleChanged.value
  || JSON.stringify(working.value) !== JSON.stringify(props.definition))
const forms = computed(() => formsCopy[locale.value])
const start = computed(() => props.start ?? 1)
const inspector = useTemplateRef<InstanceType<typeof FormInspector>>('inspector')
const target = ref('')
const localIssues = shallowRef<DefinitionIssue[]>([])
const extra = ref<typeof additionalTypes[number]>('claim')
function inspect(id: string, draft = working.value) {
  target.value = id
  inspected.value = draft
  localIssues.value = []
  error.value = ''
  moved.value = undefined
  void nextTick(() => document.getElementById('forms-inspector-heading')?.focus())
}
function leaveInspector() {
  const id = target.value
  target.value = ''
  inspected.value = undefined
  localIssues.value = []
  error.value = ''
  if (page.value && working.value.questions.some(item => item.id === id)) focusButton('-settings-' + id)
  else focus(active.value || '-overview')
}
async function cancelSettings() {
  if (await props.guard(inspectionChanged.value)) leaveInspector()
}
function finishSettings() {
  if (!inspected.value) return
  if (page.value) {
    const issues = builderIssues(inspected.value, 'section')
    const index = inspected.value.questions.findIndex(item => item.id === target.value)
    const questionIssues = issues.filter(issue => issue.path[0] === 'questions' && issue.path[1] === index)
    if (questionIssues.length) {
      localIssues.value = questionIssues
      void nextTick(() => inspector.value?.focusErrors())
      return
    }
    if (issues.some(issue => !issue.path.length)) {
      error.value = 'invalidRule'
      focus('-error')
      return
    }
  }
  working.value = inspected.value
  leaveInspector()
}
function addExtra() {
  if (!rename()) return
  const result = addToSection(working.value, active.value, extra.value, toRaw(props.library?.financial))
  if (result) inspect(result.id, result.definition)
}
async function focusErrors(issues: DefinitionIssue[] = []) {
  target.value = 'settings'
  inspected.value = working.value
  localIssues.value = props.library?.issues ?? issues
  await nextTick()
  await inspector.value?.focusErrors()
}
function submitBuilder() {
  if (!props.writable) return
  if (page.value) return finishSection()
  if (props.library && !rows.value.length) return

  if (!props.library) {
    const issues = builderIssues(working.value)
    if (issues.length) return focusErrors(issues)
  }
  emit('save', working.value)
}
function finishSection() {
  if (!rename()) return
  if (builderIssues(working.value, 'section').length) {
    error.value = 'invalidStructure'
    focus('-error')
    return
  }
  close(active.value)
}
function jump(action: SectionAction) {
  if (props.outlineId) return emit('select', action)
  if (!props.writable) return
  if (action.kind === 'add') open()
  else if (action.kind === 'move') move(action.index, action.delta)
  else open(action.page)
}
let directSection = false
function enter(action: SectionAction) {
  directSection = action.kind !== 'move'
  jump(action)
}
defineExpose({ dirty, focusErrors, enter })
watch(working, value => {
  if (props.library && value !== props.definition) emit('update', value)
})
async function cancelQuestion() {
  if (!await props.guard(!!promptEditor.value?.dirty)) return
  const id = editing.value?.question?.id
  editing.value = undefined
  error.value = ''
  focusButton(id ? '-edit-question-' + id : '-add-question')
}
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const error = ref<'' | 'missing' | 'invalidRule' | 'invalidStructure' | 'blocked'>('')
const conflictId = ref('')
function invalidTitle(key: typeof languages[number]) {
  return !title.value[key].trim() || title.value[key].length > 200
}
const errorMessage = computed(() => {
  switch (error.value) {
    case '': return ''
    case 'missing': return languages.some(invalidTitle) ? copy.value.missing : ''
    case 'blocked': return copy.value.blocked + ' — ' + conflictId.value
    default: return forms.value[error.value]
  }
})
const moved = shallowRef<{ name: Page['title']; position: number }>()
const instanceId = useId()
const prefix = computed(() => props.outlineId ?? instanceId)
const placement = computed(() => {
  const groups = designerContainers(working.value).filter(item => item.id !== item.pageId)
  return new Map(groups.flatMap(group => group.questionIds.map(id => [id, group.title[locale.value]] as const)))
})
const rows = computed(() => working.value.pages.map((item, index) => ({
  item, index, questions: pageIds(item).flatMap(id => working.value.questions.find(question => question.id === id) ?? []),
})).filter(row => !active.value || row.item.id === active.value))
watch([() => props.definition, () => props.writable], () => {
  if (props.writable && props.library && props.definition === working.value) return
  inspected.value = undefined
  target.value = ''
  directSection = false
  working.value = props.definition
  active.value = ''
  editing.value = undefined
  error.value = ''
  moved.value = undefined
})
function focus(id: string) {
  void nextTick(() => document.getElementById(prefix.value + id)?.focus())
}
function focusButton(id: string) {
  void nextTick(() => document.getElementById(prefix.value + id)?.shadowRoot?.querySelector('button')?.focus())
}
function open(item?: Page) {
  checkpoint.value = working.value
  const target = item ?? { id: 'p_' + nanoid(), title: blank(), questionIds: [], branches: [], groups: [] }
  if (!item) working.value = { ...working.value, pages: [...working.value.pages, target] }
  active.value = target.id
  title.value = { ...target.title }
  error.value = ''
  moved.value = undefined
  focus(target.id)
}
function close(id: string) {
  directSection = false
  active.value = ''
  error.value = ''
  focus(id)
}
async function cancel() {
  if (directSection) return emit('cancel')
  if (!await props.guard(titleChanged.value || JSON.stringify(working.value) !== JSON.stringify(checkpoint.value))) return
  working.value = checkpoint.value
  moved.value = undefined
  const id = page.value?.id
  active.value = error.value = ''
  focusButton(id ? '-edit-section-' + id : '-add-section')
}
function rename() {
  if (languages.some(invalidTitle)) {
    error.value = 'missing'
    focus('-error')
    return false
  }
  working.value = { ...working.value, pages: working.value.pages.map(item => item.id === active.value
    ? { ...item, title: { en: title.value.en.trim(), fr: title.value.fr.trim() } } : item) }
  error.value = ''
  return true
}
function accept(candidate: Definition) {
  const conflict = dependency(candidate)
  conflictId.value = conflict ?? ''
  error.value = conflict ? 'blocked' : ''
  if (conflict) {
    focus('-error')
    return false
  }
  working.value = candidate
  return true
}
function remove() {
  dialog.value?.close()
  if (accept(ordered(working.value, working.value.pages.filter(item => item.id !== active.value)))) close('-overview')
}
function editQuestion(question?: Question) {
  if (page.value && props.writable && rename()) editing.value = { question }
}
function returnToPage(id?: string) {
  editing.value = undefined
  error.value = ''
  focus(id ?? active.value)
}
function save(question: Question) {
  if (accept(saveQuestion(working.value, active.value, question))) returnToPage(question.id)
}
function move(index: number, delta: 1 | -1, question?: Question) {
  const candidate = question ? moveQuestion(working.value, question.id, delta) : moveSection(working.value, index, delta)
  if (!accept(candidate)) return
  const target = candidate.pages[index + delta]
  const name = question?.label ?? target?.title
  moved.value = name && { name, position: index + delta + (question ? 1 : start.value) }
  focus(question?.id ?? target?.id ?? '-overview')
}
function boundary(item: Page, id: string, delta: 1 | -1) {
  const ids = [item, ...nestedGroups(item.groups)].find(node => node.questionIds.includes(id))?.questionIds
  return !ids?.[ids.indexOf(id) + delta]
}
function typeName(question: Question) {
  const kind = answerKind(question)
  if (kind) return copy.value.types[kind][0]
  const additional = additionalTypes.find(item => item === question.type)
  return additional ? forms.value[additional] : forms.value.selectedField
}
</script>

<template>
  <div :id="prefix + '-overview'" tabindex="-1" class="form-builder">
    <p v-if="errorMessage" :id="prefix + '-error'" role="alert" tabindex="-1">{{ errorMessage }}</p>
    <div v-if="writable" role="status">
      <template v-if="moved">{{ moved.name[locale] }} — {{ copy.moved }} {{ moved.position }}</template>
    </div>
    <FormInspector v-if="writable && inspected" ref="inspector" :definition="inspected" @update:definition="inspected = $event; error = ''; localIssues = []" :target="target" :locale="locale"
      :specialized="inspected.questions.some(question => question.id === target && !answerKind(question))"
      :issues="localIssues" :financial="library?.financial"
      :done-label="copy.done" @done="finishSettings" @cancel="cancelSettings" />
    <AdminFormQuestion :key="agencyId" :agency-id="agencyId" ref="promptEditor" v-else-if="editing && writable" :sources="sources" :question-count="working.questions.length" :question="editing.question" :section="title[locale]"
      @cancel="cancelQuestion" @save="save" />
    <component :is="writable ? 'form' : 'div'" v-else novalidate @submit.prevent.stop="submitBuilder">
      <gcds-button type="button" v-if="outlineId" :id="prefix + '-settings'" :lang="locale" button-role="secondary" @gcdsClick="emit('settings')">{{ forms.formSettings }}</gcds-button>
      <template v-if="writable && !page">
        <component :is="library ? 'h2' : 'h4'" id="forms-mode-heading" tabindex="-1">{{ library ? forms.configure : forms.formSettings }}</component>
        <div class="translations">
          <gcds-input v-for="key in languages" :key="key" :input-id="'forms-title-' + key" :name="'forms-title-' + key"
            :lang="locale" :label="key === 'en' ? forms.englishTitle : forms.frenchTitle" :value="working.title[key]"
            required :maxlength="200" validate-on="other" @gcdsInput="working = { ...working, title: { ...working.title, [key]: adminInput($event) } }" />
        </div>
        <gcds-details :lang="locale" :details-title="forms.messages">
          <FormMessages v-model:definition="working" :locale="locale" />
        </gcds-details>
        <gcds-select v-if="working.attachments || !working.designer" select-id="forms-attachments" name="forms-attachments"
          :label="forms.attachmentPolicy" :hint="forms.attachmentsHelp" :value="working.attachments?.enabled ? 'yes' : 'no'"
          validate-on="other" :lang="locale" @gcdsChange="working = { ...working, attachments: { enabled: adminInput($event) === 'yes' } }">
          <option value="yes">{{ forms.yes }}</option><option value="no">{{ forms.no }}</option>
        </gcds-select>
      </template>
      <section v-for="{ item, index, questions } in rows" :key="item.id">
        <div class="bar section-heading">
          <component :is="library ? 'h3' : 'h4'" :id="prefix + item.id" tabindex="-1">{{ index + start }}. {{ item.title[locale] || copy.add }}</component>
          <div v-if="!page && (writable || outlineId)" class="tools">
            <gcds-button type="button" v-if="rows.length > 1" size="small" :lang="locale" button-role="secondary" :disabled="index === 0" @gcdsClick="jump({ kind: 'move', index, delta: -1 })">{{ copy.up }}</gcds-button>
            <gcds-button type="button" v-if="rows.length > 1" size="small" :lang="locale" button-role="secondary" :disabled="index === rows.length - 1" @gcdsClick="jump({ kind: 'move', index, delta: 1 })">{{ copy.down }}</gcds-button>
            <gcds-button type="button" size="small" :lang="locale" button-role="secondary" :id="prefix + '-edit-section-' + item.id" @gcdsClick="jump({ kind: 'edit', page: item })">{{ copy.edit }}</gcds-button>
          </div>
        </div>
        <div v-if="page && writable" class="translations">
          <gcds-input v-for="key in languages" :key="key" :lang="locale" :input-id="'section-' + key" :name="'section-' + key"
            :label="copy.title + ' — ' + copy[key]" required :maxlength="200" validate-on="other" :value="title[key]"
            :error-message="error === 'missing' && invalidTitle(key) ? copy.titleError : ''"
            @gcdsInput="title[key] = adminInput($event)" />
        </div>
        <p v-if="page && writable && questions.some(question => answerKind(question))">{{ copy.removal }}</p>
        <p v-if="!questions.length">{{ copy.empty }}</p>
        <ol v-else role="list" :class="{ summary: !page }">
          <li v-for="(question, position) in questions" :id="prefix + question.id" :key="question.id" tabindex="-1">
            <div>
              <span v-if="placement.has(question.id)" class="placement">{{ placement.get(question.id) }}</span>
              <strong>{{ question.label[locale] }}</strong>
            </div>
            <span>{{ typeName(question) }} · {{ question.type === 'computed' ? copy.displayOnly : question.required ? copy.required : copy.omitted }}</span>
            <div v-if="page && writable" class="tools">
              <gcds-button type="button" size="small" :lang="locale" button-role="secondary" :disabled="boundary(item, question.id, -1)" @gcdsClick="move(position, -1, question)">{{ copy.up }}</gcds-button>
              <gcds-button type="button" size="small" :lang="locale" button-role="secondary" :disabled="boundary(item, question.id, 1)" @gcdsClick="move(position, 1, question)">{{ copy.down }}</gcds-button>
              <gcds-button type="button" v-if="answerKind(question)" size="small" :lang="locale" button-role="secondary" :id="prefix + '-edit-question-' + question.id" @gcdsClick="editQuestion(question)">{{ copy.editQuestion }}</gcds-button>
              <gcds-button type="button" :id="prefix + '-settings-' + question.id" size="small" :lang="locale" button-role="secondary" @gcdsClick="inspect(question.id)">{{ answerKind(question) ? forms.rules : copy.settings }}</gcds-button>
            </div>
          </li>
        </ol>
        <div v-if="page && writable" class="section-actions">
          <gcds-details v-if="library?.agreement" :lang="locale" :details-title="forms.financialFields">
            <slot name="funding" />
            <gcds-select v-if="library.financial" select-id="forms-add-type" name="forms-add-type" :label="forms.addType" :value="extra" :lang="locale"
              validate-on="other" @gcdsChange="extra = additionalTypes.find(kind => kind === adminInput($event)) ?? extra">
              <option v-for="kind in additionalTypes" :key="kind" :value="kind">{{ forms[kind] }}</option>
            </gcds-select>
            <gcds-button type="button" v-if="library.financial" :lang="locale" button-role="secondary" :disabled="working.questions.length >= maximumFields" @gcdsClick="addExtra">{{ forms.add }}</gcds-button>
          </gcds-details>
          <gcds-button type="button" :lang="locale" button-role="secondary" :disabled="working.questions.length >= maximumFields" :id="prefix + '-add-question'" @gcdsClick="editQuestion()">{{ copy.addQuestion }}</gcds-button>
          <gcds-details :lang="locale" :details-title="forms.routing">
            <DesignerStructure :definition="working" :locale="locale" :page-id="item.id" @update:definition="working = ordered($event, $event.pages)" />
          </gcds-details>
          <div class="bar footer">
            <div class="tools">
              <gcds-button type="submit" :lang="locale">{{ copy.done }}</gcds-button>
              <gcds-button type="button" :lang="locale" button-role="secondary" @gcdsClick="cancel">{{ copy.cancel }}</gcds-button>
            </div>
            <gcds-button type="button" :lang="locale" button-role="danger" @gcdsClick="dialog?.showModal()">{{ copy.remove }}</gcds-button>
          </div>
        </div>
      </section>
      <div v-if="!page && (writable || outlineId)">
        <gcds-button type="button" :lang="locale" button-role="secondary" :disabled="rows.length >= 30" :id="prefix + '-add-section'" @gcdsClick="jump({ kind: 'add' })">{{ copy.add }}</gcds-button>
        <div v-if="writable" class="tools footer">
          <gcds-button type="submit" :lang="locale" :disabled="!!library && !rows.length">{{ library ? forms.save : copy.save }}</gcds-button>
          <gcds-button type="button" v-if="library" :lang="locale" button-role="secondary" :disabled="!rows.length" @gcdsClick="emit('preview')">{{ forms.preview }}</gcds-button>
          <gcds-button type="button" v-else :lang="locale" button-role="secondary" @gcdsClick="emit('cancel')">{{ copy.cancel }}</gcds-button>
        </div>
      </div>
      <dialog v-if="page && writable" ref="dialog" :aria-labelledby="prefix + '-delete'">
        <h4 :id="prefix + '-delete'">{{ copy.remove }} — {{ title[locale] || page.title[locale] || copy.add }}</h4>
        <p>{{ copy.count }} — {{ pageIds(page).length }}</p>
        <div class="dialog-actions">
          <gcds-button type="button" :lang="locale" button-role="secondary" @gcdsClick="dialog?.close()">{{ copy.cancel }}</gcds-button>
          <gcds-button type="button" :lang="locale" button-role="danger" @gcdsClick="remove">{{ copy.confirm }}</gcds-button>
        </div>
      </dialog>
    </component>
  </div>
</template>

<style scoped>
.form-builder { container-type: inline-size; overflow-wrap: anywhere; max-inline-size: 65rem; }
section { margin-block: 1.5rem; }
.bar, .tools { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; }
.bar { justify-content: space-between; }
.bar :is(h2,h3,h4) { margin: 0; }
.section-heading { background: #eef1f4; padding: .75rem 1rem; }
.section-heading :is(h3,h4) { font: var(--gcds-font-text); font-weight: 700; }
.translations { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: 1rem; margin-block: 1.25rem; }
ol { list-style: none; margin: 0; padding: 0; }
li { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) auto; gap: 1rem; align-items: center; border-bottom: 1px solid var(--gcds-border-default); padding: 1rem; }
.summary li { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
.placement { display: block; }
li span { color: var(--gcds-text-secondary); font: var(--gcds-font-text-small); }
.section-actions { margin-top: 1.5rem; }
.footer { margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--gcds-border-default); gap: 1rem; }
[tabindex="-1"]:focus-visible { outline: var(--gcds-outline-width) solid var(--gcds-focus-background); }
@container (max-width: 44rem) {
  li, .summary li { grid-template-columns: minmax(0, 1fr); gap: .5rem; padding-inline: .5rem; }
}
</style>

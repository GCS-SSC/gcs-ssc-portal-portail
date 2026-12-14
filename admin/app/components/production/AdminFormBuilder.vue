<script setup lang="ts">
import { nanoid } from 'nanoid'
import { maximumFields, nestedGroups } from '@gcs-ssc-portal-portail/forms'
import AdminFormQuestion from './AdminFormQuestion.vue'
import { formsCopy } from '@gcs-ssc-portal-portail/forms/forms-copy'
import { DesignerStructure, FormInspector, FormMessages } from '@gcs-ssc-portal-portail/forms/components'
import type { DefinitionIssue, FinancialConfig } from '@gcs-ssc-portal-portail/forms'
import { additionalTypes, addToSection, answerKind, blank, dependency, languages, moveQuestion, moveSection, ordered, pageIds, saveQuestion } from '~/domain/applicationSections'
import type { Definition, Page, Question, SectionAction } from '~/domain/applicationSections'
import { applicationSections } from '~/locales/applicationSections'

const props = defineProps<{
  definition: Definition
  start?: number
  outlineId?: string
  writable: boolean
  library?: { issues: DefinitionIssue[]; financial?: FinancialConfig; financialReference?: string }
  guard: (changed: boolean) => boolean | Promise<boolean>
}>()
const emit = defineEmits<{ save: [definition: Definition]; cancel: []; update: [definition: Definition]; preview: []; select: [action: SectionAction] }>()
const { locale } = useLocale()
const copy = computed(() => applicationSections[locale.value])
const working = shallowRef(props.definition)
const checkpoint = shallowRef(props.definition)
const active = ref('')
const page = computed(() => working.value.pages.find(item => item.id === active.value))
const title = ref(blank())
const editing = shallowRef<{ question?: Question }>()
const promptEditor = useTemplateRef<InstanceType<typeof AdminFormQuestion>>('promptEditor')
const titleChanged = computed(() => !!page.value && languages.some(key => title.value[key] !== page.value?.title[key]))
const dirty = computed(() => !!promptEditor.value?.dirty || titleChanged.value
  || JSON.stringify(working.value) !== JSON.stringify(props.definition))
const forms = computed(() => formsCopy[locale.value])
const start = computed(() => props.start ?? 1)
const inspector = useTemplateRef<InstanceType<typeof FormInspector>>('inspector')
const target = ref('')
const extra = ref<typeof additionalTypes[number]>('currency')
const available = computed(() => additionalTypes.filter(kind => props.library?.financial || !['claim', 'forecast'].includes(kind)))
function inspect(id: string) {
  target.value = id
  void nextTick(() => document.getElementById('forms-inspector-heading')?.focus())
}
function finishSettings() {
  const id = target.value
  target.value = ''
  focus(working.value.questions.some(item => item.id === id) ? id : active.value || '-overview')
}
function addExtra() {
  if (!rename()) return
  const result = addToSection(working.value, active.value, extra.value, toRaw(props.library?.financial))
  if (!result) return
  working.value = result.definition
  inspect(result.id)
}
async function focusErrors() {
  target.value = 'settings'
  await nextTick()
  await inspector.value?.focusErrors()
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
const error = ref('')
const status = ref('')
const instanceId = useId()
const prefix = computed(() => props.outlineId ?? instanceId)
const rows = computed(() => working.value.pages.map((item, index) => ({
  item, index, questions: pageIds(item).flatMap(id => working.value.questions.find(question => question.id === id) ?? []),
})).filter(row => !active.value || row.item.id === active.value))
watch([() => props.definition, () => props.writable], () => {
  if (props.library && props.definition === working.value) return
  working.value = props.definition
  active.value = ''
  editing.value = undefined
  error.value = status.value = ''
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
  status.value = error.value = ''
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
  const id = page.value?.id
  active.value = error.value = ''
  focusButton(id ? '-edit-section-' + id : '-add-section')
}
function rename() {
  if (languages.some(key => !title.value[key].trim() || title.value[key].length > 200)) {
    error.value = copy.value.missing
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
  error.value = conflict ? copy.value.blocked + ' — ' + conflict : ''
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
  status.value = name?.[locale.value] + ' — ' + copy.value.moved + ' ' + (index + delta + (question ? 1 : start.value))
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
  return additional ? forms.value[additional === 'currency' ? 'currencyAmount' : additional] : forms.value.selectedField
}
</script>

<template>
  <div :id="prefix + '-overview'" tabindex="-1" class="form-builder">
    <p v-if="error" :id="prefix + '-error'" role="alert" tabindex="-1">{{ error }}</p>
    <div v-if="writable" role="status">{{ status }}</div>
    <FormInspector v-if="library && target" ref="inspector" v-model:definition="working" :target="target" :locale="locale"
      :specialized="working.questions.some(question => question.id === target && !answerKind(question))"
      :issues="library.issues" :financial="library.financial" :financial-reference="library.financialReference"
      :done-label="copy.done" @done="finishSettings" />
    <AdminFormQuestion ref="promptEditor" v-else-if="editing && writable" :question="editing.question" :section="title[locale]"
      @cancel="cancelQuestion" @save="save" />
    <template v-else>
      <template v-if="library && !page">
        <h2 id="forms-mode-heading" tabindex="-1">{{ forms.configure }}</h2>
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
            <gcds-button v-if="rows.length > 1" size="small" :lang="locale" button-role="secondary" :disabled="index === 0" @gcdsClick="jump({ kind: 'move', index, delta: -1 })">{{ copy.up }}</gcds-button>
            <gcds-button v-if="rows.length > 1" size="small" :lang="locale" button-role="secondary" :disabled="index === rows.length - 1" @gcdsClick="jump({ kind: 'move', index, delta: 1 })">{{ copy.down }}</gcds-button>
            <gcds-button size="small" :lang="locale" button-role="secondary" :id="prefix + '-edit-section-' + item.id" @gcdsClick="jump({ kind: 'edit', page: item })">{{ copy.edit }}</gcds-button>
          </div>
        </div>
        <div v-if="page && writable" class="translations">
          <gcds-input v-for="key in languages" :key="key" :lang="locale" :input-id="'section-' + key" :name="'section-' + key"
            :label="copy.title + ' — ' + copy[key]" required :maxlength="200" validate-on="other" :value="title[key]"
            @gcdsInput="title[key] = adminInput($event)" />
        </div>
        <p v-if="!questions.length">{{ copy.empty }}</p>
        <ol v-else role="list" :class="{ summary: !page }">
          <li v-for="(question, position) in questions" :id="prefix + question.id" :key="question.id" tabindex="-1">
            <strong>{{ question.label[locale] }}</strong>
            <span>{{ typeName(question) }} · {{ question.required ? copy.required : copy.omitted }}</span>
            <div v-if="page && writable" class="tools">
              <gcds-button size="small" :lang="locale" button-role="secondary" :disabled="boundary(item, question.id, -1)" @gcdsClick="move(position, -1, question)">{{ copy.up }}</gcds-button>
              <gcds-button size="small" :lang="locale" button-role="secondary" :disabled="boundary(item, question.id, 1)" @gcdsClick="move(position, 1, question)">{{ copy.down }}</gcds-button>
              <gcds-button v-if="answerKind(question)" size="small" :lang="locale" button-role="secondary" :id="prefix + '-edit-question-' + question.id" @gcdsClick="editQuestion(question)">{{ copy.editQuestion }}</gcds-button>
              <gcds-button v-if="library" size="small" :lang="locale" button-role="secondary" @gcdsClick="inspect(question.id)">{{ copy.settings }}</gcds-button>
            </div>
          </li>
        </ol>
        <div v-if="page && writable" class="section-actions">
          <gcds-details v-if="library" :lang="locale" :details-title="copy.additional">
            <slot name="funding" />
            <gcds-select select-id="forms-add-type" name="forms-add-type" :label="forms.addType" :value="extra" :lang="locale"
              validate-on="other" @gcdsChange="extra = available.find(kind => kind === adminInput($event)) ?? extra">
              <option v-for="kind in available" :key="kind" :value="kind">{{ forms[kind === 'currency' ? 'currencyAmount' : kind] }}</option>
            </gcds-select>
            <gcds-button :lang="locale" button-role="secondary" :disabled="working.questions.length + (extra === 'repeat' ? 2 : 1) > maximumFields" @gcdsClick="addExtra">{{ forms.add }}</gcds-button>
          </gcds-details>
          <gcds-button :lang="locale" button-role="secondary" :disabled="working.questions.length >= maximumFields" :id="prefix + '-add-question'" @gcdsClick="editQuestion()">{{ copy.addQuestion }}</gcds-button>
          <gcds-details v-if="library && questions.length" :lang="locale" :details-title="forms.routing">
            <DesignerStructure :definition="working" :locale="locale" :page-id="item.id" @update:definition="working = ordered($event, $event.pages)" />
          </gcds-details>
          <div class="bar footer">
            <div class="tools">
              <gcds-button :lang="locale" @gcdsClick="rename() && close(item.id)">{{ copy.done }}</gcds-button>
              <gcds-button :lang="locale" button-role="secondary" @gcdsClick="cancel">{{ copy.cancel }}</gcds-button>
            </div>
            <gcds-button :lang="locale" button-role="danger" @gcdsClick="dialog?.showModal()">{{ copy.remove }}</gcds-button>
          </div>
        </div>
      </section>
      <div v-if="!page && (writable || outlineId)">
        <gcds-button :lang="locale" button-role="secondary" :disabled="rows.length >= 30" :id="prefix + '-add-section'" @gcdsClick="jump({ kind: 'add' })">{{ copy.add }}</gcds-button>
        <div v-if="writable" class="tools footer">
          <gcds-button :lang="locale" :disabled="!!library && !rows.length" @gcdsClick="emit('save', working)">{{ library ? forms.save : copy.save }}</gcds-button>
          <gcds-button v-if="library" :lang="locale" button-role="secondary" :disabled="!rows.length" @gcdsClick="emit('preview')">{{ forms.preview }}</gcds-button>
          <gcds-button v-else :lang="locale" button-role="secondary" @gcdsClick="emit('cancel')">{{ copy.cancel }}</gcds-button>
        </div>
      </div>
      <dialog v-if="page && writable" ref="dialog" :aria-labelledby="prefix + '-delete'">
        <h4 :id="prefix + '-delete'">{{ copy.remove }} — {{ title[locale] || page.title[locale] || copy.add }}</h4>
        <p>{{ copy.count }} — {{ pageIds(page).length }}</p>
        <div class="dialog-actions">
          <gcds-button :lang="locale" button-role="secondary" @gcdsClick="dialog?.close()">{{ copy.cancel }}</gcds-button>
          <gcds-button :lang="locale" button-role="danger" @gcdsClick="remove">{{ copy.confirm }}</gcds-button>
        </div>
      </dialog>
    </template>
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
li span { color: var(--gcds-text-secondary); font: var(--gcds-font-text-small); }
.section-actions { margin-top: 1.5rem; }
.footer { margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--gcds-border-default); gap: 1rem; }
[tabindex="-1"]:focus-visible { outline: var(--gcds-outline-width) solid var(--gcds-focus-background); }
@container (max-width: 44rem) {
  li, .summary li { grid-template-columns: minmax(0, 1fr); gap: .5rem; padding-inline: .5rem; }
}
</style>

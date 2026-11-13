<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { baseQuestionId, parseList, resolveSurvey, validateAnswers } from '../../survey'
import type { SurveyAnswers, SurveyDefinition, SurveyQuestion } from '../../survey'
import { previewRuleMessages, repeatEntryOrdinal } from '../../survey/presentation'
import { formsCopy } from '../../locales/forms'
import FinancialPreview from './FinancialPreview.vue'

const props = defineProps<{ definition: SurveyDefinition; revisionNumber: number | null; language: 'en' | 'fr' }>()
const locale = computed(() => props.language)
const copy = computed(() => formsCopy[locale.value])
const answers = ref<SurveyAnswers>({})
const attempted = ref(false)
const summary = ref<HTMLElement | null>(null)
const heading = ref<HTMLElement | null>(null)
const success = ref<HTMLElement | null>(null)
const uploaderKey = ref(0)
const uploaderAutofocusKey = ref<number | null>(null)
const uploader = ref<HTMLElement | null>(null)
const attachmentLimit = ref<HTMLElement | null>(null)
const attachmentSequence = ref(1)
const attachments = ref<{ id: number; name: string; size: number; mediaType: string }[]>([])
const resolved = computed(() => resolveSurvey(props.definition, answers.value))
const activeFields = computed(() => resolved.value.questionIds.flatMap(id => {
  const question = props.definition.questions.find(item => item.id === baseQuestionId(id))
  return question ? [{ id, question }] : []
}))
const errors = computed(() => attempted.value ? validateAnswers(props.definition, answers.value) : {})
const details = computed(() => attempted.value ? previewRuleMessages({ definition: props.definition, answers: answers.value, locale: locale.value }) : {})
const errorLinks = computed(() => Object.fromEntries(activeFields.value.filter(field => errors.value[field.id]).map(field => [`#${fieldId(field.id)}`, `${label(field.question, field.id)}: ${errorFor(field.id)}`])))
function value(event: Event) {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
function fieldId(id: string) { return `forms-preview-${id.split('@').map(part => `${part.length}_${part}`).join('-')}` }
function label(question: SurveyQuestion, id: string) {
  const ordinal = repeatEntryOrdinal({ definition: props.definition, answers: answers.value, key: id })
  return `${question.label[locale.value]}${ordinal === undefined ? '' : ` · ${copy.value.entry} ${ordinal}`}`
}
function errorFor(id: string) { return errors.value[id] ? details.value[id] ?? copy.value.answerError : '' }
function update(id: string, next: string) { answers.value = { ...answers.value, [id]: next } }
function repeatChildren(id: string) { return new Set(props.definition.pages.flatMap(page => page.groups.filter(group => group.repeatFor === baseQuestionId(id)).flatMap(group => group.questionIds))) }
async function addEntry(id: string) {
  const question = props.definition.questions.find(item => item.id === baseQuestionId(id))
  if (question?.type !== 'repeat') return
  const rows = parseList(answers.value[id], question.maxItems)
  if (rows.length >= question.maxItems) return
  let sequence = rows.length + 1
  while (rows.some(row => row.id === `r_${sequence}`)) sequence++
  update(id, JSON.stringify([...rows, { id: `r_${sequence}`, value: '' }]))
  await nextTick()
  const children = repeatChildren(id)
  const child = activeFields.value.find(field => children.has(baseQuestionId(field.id)) && field.id.endsWith(`@r_${sequence}`))
  if (child) document.getElementById(fieldId(child.id))?.focus()
}
async function removeEntry(id: string, rowId: string) {
  const childIds = repeatChildren(id)
  const sourcePath = id.split('@').slice(1)
  const retained = Object.fromEntries(Object.entries(answers.value).filter(([key]) => {
    if (!childIds.has(baseQuestionId(key))) return true
    const path = key.split('@').slice(1)
    return !sourcePath.every((part, index) => path[index] === part) || path[sourcePath.length] !== rowId
  }))
  answers.value = { ...retained, [id]: JSON.stringify(parseList(answers.value[id]).filter(row => row.id !== rowId)) }
  await nextTick()
  document.getElementById(`${fieldId(id)}-add-entry`)?.focus()
}
async function check() {
  attempted.value = true
  await nextTick()
  if (Object.keys(errorLinks.value).length) summary.value?.focus()
  else success.value?.focus()
}
function clear() {
  answers.value = {}
  attempted.value = false
  attachments.value = []
  uploaderAutofocusKey.value = null
  uploaderKey.value++
}
async function restart() { clear(); await nextTick(); heading.value?.focus() }
async function chooseFiles(event: Event) {
  const target = event.target
  if (!target || target !== uploader.value || !('files' in target) || !(target.files instanceof FileList)) return
  const remaining = Math.max(0, 10 - attachments.value.length)
  const metadata = Array.from(target.files).slice(0, remaining).map(file => ({ id: attachmentSequence.value++, name: file.name, size: file.size, mediaType: file.type }))
  attachments.value = [...attachments.value, ...metadata]
  const selectionKey = uploaderKey.value + 1
  uploaderAutofocusKey.value = selectionKey
  uploaderKey.value = selectionKey
  await nextTick()
  if (selectionKey !== uploaderKey.value || !uploader.value?.isConnected) return
  if (attachments.value.length >= 10) attachmentLimit.value?.focus()
}
async function removeAttachment(id: number) {
  attachments.value = attachments.value.filter(item => item.id !== id)
  await nextTick()
  document.getElementById('forms-preview-uploader')?.focus()
}
watch(() => props.definition, clear)
</script>

<template>
  <form novalidate class="form-preview" :lang="locale" @submit.prevent.stop="check">
    <h2 ref="heading" tabindex="-1">{{ definition.title[locale] }}</h2>
    <p>{{ revisionNumber === null ? copy.previewDraft : `${copy.previewVersion} ${revisionNumber}` }}</p>
    <p>{{ copy.previewHint }}</p>
    <gcds-error-summary v-if="attempted && Object.keys(errorLinks).length" ref="summary" tabindex="-1" :heading="copy.previewErrors" :error-links="JSON.stringify(errorLinks)" :listen="false" :lang="locale" />
    <div v-for="field in activeFields" :key="field.id" class="preview-field">
      <FinancialPreview v-if="field.question.type === 'claim' || field.question.type === 'forecast'" :question="field.question" :model-value="answers[field.id] ?? ''" :field-id="fieldId(field.id)" :show-errors="attempted" :language="locale" @update:model-value="update(field.id, $event)" />
      <fieldset v-else-if="field.question.type === 'repeat'" :id="fieldId(field.id)" tabindex="-1" :aria-describedby="errorFor(field.id) ? `${fieldId(field.id)}-error` : undefined" class="repeat-field">
        <legend>{{ label(field.question, field.id) }} <span v-if="field.question.required">({{ copy.required }})</span></legend>
        <p v-if="field.question.hint">{{ field.question.hint[locale] }}</p>
        <gcds-error-message v-if="errorFor(field.id)" :id="`${fieldId(field.id)}-error`" :message-id="`${fieldId(field.id)}-error-message`" :lang="locale">{{ errorFor(field.id) }}</gcds-error-message>
        <p v-if="!parseList(answers[field.id]).length">{{ copy.noEntries }}</p>
        <div v-for="(row, index) in parseList(answers[field.id])" :key="row.id" class="entry">
          <span>{{ copy.entry }} {{ index + 1 }} · {{ row.id }}</span><gcds-button type="button" button-role="secondary" size="small" @click="removeEntry(field.id, row.id)">{{ copy.removeEntry }} {{ index + 1 }}: {{ field.question.label[locale] }}</gcds-button>
        </div>
        <gcds-button :id="`${fieldId(field.id)}-add-entry`" type="button" button-role="secondary" :disabled="parseList(answers[field.id]).length >= field.question.maxItems" @click="addEntry(field.id)">{{ copy.addEntry }}</gcds-button>
      </fieldset>
      <gcds-textarea v-else-if="field.question.type === 'textarea'" :id="fieldId(field.id)" :textarea-id="fieldId(field.id)" :name="fieldId(field.id)" :label="label(field.question, field.id)" :hint="field.question.hint?.[locale]" :value="answers[field.id] ?? ''" :required="field.question.required" :maxlength="field.question.maxLength" :error-message="errorFor(field.id)" :lang="locale" rows="5" validate-on="other" @gcdsInput="update(field.id, value($event))" />
      <gcds-select v-else-if="field.question.type === 'select'" :id="fieldId(field.id)" :select-id="fieldId(field.id)" :name="fieldId(field.id)" :label="label(field.question, field.id)" :hint="field.question.hint?.[locale]" :value="answers[field.id] ?? ''" :required="field.question.required" :error-message="errorFor(field.id)" :lang="locale" validate-on="other" @gcdsChange="update(field.id, value($event))"><option value="">{{ copy.choose }}</option><option v-for="option in field.question.options" :key="option.value" :value="option.value">{{ option.label[locale] }}</option></gcds-select>
      <gcds-input v-else-if="field.question.type === 'text'" :id="fieldId(field.id)" :input-id="fieldId(field.id)" :name="fieldId(field.id)" :label="label(field.question, field.id)" :hint="field.question.hint?.[locale]" :value="answers[field.id] ?? ''" :required="field.question.required" :maxlength="field.question.maxLength" :error-message="errorFor(field.id)" :lang="locale" validate-on="other" @gcdsInput="update(field.id, value($event))" />
    </div>
    <section v-if="definition.attachments?.enabled" class="attachments" aria-labelledby="forms-preview-attachments-heading">
      <h3 id="forms-preview-attachments-heading">{{ copy.attachments }}</h3><p>{{ copy.attachmentsHelp }}</p>
      <gcds-file-uploader id="forms-preview-uploader" ref="uploader" :key="uploaderKey" uploader-id="forms-preview-files" name="forms-preview-files" :label="copy.selectFile" :hint="copy.fileHint" :lang="locale" multiple validate-on="other" :autofocus="uploaderAutofocusKey === uploaderKey && attachments.length < 10" :disabled="attachments.length >= 10" @gcdsInput="chooseFiles" />
      <p v-if="attachments.length >= 10" ref="attachmentLimit" role="status" tabindex="-1">{{ copy.attachmentLimit }}</p>
      <ul v-if="attachments.length"><li v-for="attachment in attachments" :key="attachment.id">{{ attachment.name }} · {{ attachment.size }} {{ copy.bytes }} · {{ attachment.mediaType || '—' }} <gcds-button type="button" button-role="secondary" size="small" @click="removeAttachment(attachment.id)">{{ copy.removeAttachment }}: {{ attachment.name }}</gcds-button></li></ul>
    </section>
    <div class="actions"><gcds-button type="submit">{{ copy.checkAnswers }}</gcds-button><gcds-button type="button" button-role="secondary" @click="restart">{{ copy.restart }}</gcds-button></div>
    <p v-if="attempted && !Object.keys(errorLinks).length" ref="success" role="status" tabindex="-1">{{ copy.previewSuccess }}</p>
  </form>
</template>

<style scoped>
h2 { font: var(--gcds-heading-h3-desktop); } h3 { font: var(--gcds-heading-h5-desktop); }
p { max-inline-size: var(--gcds-text-character-limit, 65ch); }
.preview-field, .attachments { margin-block: 2rem; min-width: 0; }
.repeat-field { border: 1px solid #b8bfc5; padding: 1rem; min-width: 0; }
legend { font-weight: 700; padding-inline: .35rem; max-width: 100%; overflow-wrap: anywhere; }
.entry, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; margin-block: 1rem; }
.attachments li { margin-block: 1rem; overflow-wrap: anywhere; }
gcds-input, gcds-textarea, gcds-select, gcds-file-uploader { display: block; max-width: 100%; }
@media (width < 44em) { h2 { font: var(--gcds-heading-h3-mobile); } h3 { font: var(--gcds-heading-h5-mobile); } }
</style>

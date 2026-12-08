<script setup lang="ts">
import { canonicalPagePath } from '../../../../shared/page-locales'
import { nanoid } from 'nanoid'
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { createFormDefinition, validateDefinition } from '~/domain/forms'
import type { DefinitionIssue } from '~/domain/forms'
import { agencyBusinessPath, productionId, productionRevision } from '~/domain/production'
import type { ContextRevision, FormRevision } from '~/domain/production'
import { formsCopy } from '~/locales/forms'
import { productionCopy } from '~/locales/production'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { FormEditor, FormPreview } from '@gcs-ssc-portal-portail/forms/components'

const makeQuestionId = () => `q_${nanoid()}`
const props = defineProps<{ agencyId: string; formId: string; initial?: FormRevision; context?: ContextRevision; writable: boolean }>()
const emit = defineEmits<{ saved: [form: FormRevision] }>()
const { locale, localePath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const forms = computed(() => formsCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const definition = shallowRef<SurveyDefinition>(props.initial?.definition ?? createFormDefinition())
const revision = ref(props.initial?.revision ?? 0)
const issues = shallowRef<DefinitionIssue[]>([])
const preview = shallowRef<SurveyDefinition>()
const nextQuestionSequence = ref(2)
const feedback = useTemplateRef<HTMLElement>('feedback')
const editor = useTemplateRef<InstanceType<typeof FormEditor>>('editor')
const saved = ref(false)
const years = computed(() => props.context?.context.kind === 'agreement' ? props.context.context.financial : [])
const year = ref(years.value[0]?.fiscalYearId ?? '')
const financial = computed(() => years.value.find(item => item.fiscalYearId === year.value)?.balance)
const savedDefinition = ref(JSON.stringify(definition.value))
const dirty = computed(() => JSON.stringify(definition.value) !== savedDefinition.value)
const discardDialog = useTemplateRef<HTMLDialogElement>('discardDialog')
let decide: ((accepted: boolean) => void) | undefined

function guardDiscard() {
  if (!dirty.value && !busy.value) return true
  if (busy.value || decide) return false
  return new Promise<boolean>(resolve => {
    decide = resolve
    discardDialog.value?.showModal()
  })
}
onBeforeRouteLeave((to, from) => canonicalPagePath(to.path) === canonicalPagePath(from.path)
  && JSON.stringify(to.query) === JSON.stringify(from.query) ? true : guardDiscard())
onBeforeRouteUpdate((to, from) => to.path === from.path
  && to.query.agency === from.query.agency && to.query.context === from.query.context && to.query.source === from.query.source
  ? true : guardDiscard())
function resolveDiscard(accepted: boolean) {
  discardDialog.value?.close()
  decide?.(accepted)
  decide = undefined
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value && !busy.value) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  decide?.(false)
})

async function validated() {
  const result = validateDefinition(definition.value, null)
  issues.value = result.kind === 'invalid' ? result.issues : []
  if (result.kind === 'valid') return result.definition
  await nextTick()
  editor.value?.focusErrors()
}
async function save() {
  if (!props.writable || busy.value) return
  saved.value = false
  const beforeSave = JSON.stringify(definition.value)
  const snapshot = await validated()
  if (!snapshot) return
  const result = await run(() => adminRequest(
    `${agencyBusinessPath(props.agencyId)}/forms/${props.formId}`,
    z.object({ formId: productionId, revision: productionRevision }),
    { method: 'PUT', body: { expectedRevision: revision.value, definition: snapshot } },
  ))
  if (result) {
    revision.value = result.revision
    savedDefinition.value = beforeSave
    saved.value = true
    emit('saved', { ...result, definition: snapshot })
  }
  await nextTick()
  feedback.value?.focus()
}
async function openPreview() {
  preview.value = await validated()
  await nextTick()
  document.querySelector<HTMLElement>('.form-preview h2')?.focus()
}
async function closePreview() {
  preview.value = undefined
  await nextTick()
  document.getElementById('forms-mode-heading')?.focus()
}
</script>

<template>
  <DemoPageHeading :title="definition.title[locale]" />
  <p class="form-reference">{{ displayRecordId('form', formId) }}<span v-if="revision"> · {{ copy.revision }} {{ revision }}</span></p>
  <div ref="feedback" tabindex="-1">
    <AdminRequestError :code="failure" />
    <p v-if="saved" role="status">{{ copy.formSaved }}</p>
  </div>
  <template v-if="preview || !writable">
    <div v-if="writable">
      <gcds-button button-role="secondary" :lang="locale" @gcdsClick="closePreview">{{ forms.configure }}</gcds-button>
    </div>
    <FormPreview :definition="preview ?? definition" :revision-number="null" :language="locale" />
  </template>
  <template v-else>
    <gcds-select v-if="years.length > 1" select-id="authoring-fiscal-year" name="fiscal-year" :label="copy.fiscalYear"
      :lang="locale" :value="year" validate-on="other" @gcdsChange="year = adminInput($event)">
      <option v-for="item in years" :key="item.fiscalYearId" :value="item.fiscalYearId">{{ item.balance.periodStart }} · {{ displayRecordId('fiscalYear', item.fiscalYearId) }}</option>
    </gcds-select>
    <p v-if="!financial">
      {{ copy.financialFieldPrerequisite }}
      <NuxtLink :to="localePath('/forms?view=publish&agency=' + encodeURIComponent(agencyId))">{{ copy.chooseFundingRecord }}</NuxtLink>
    </p>
    <FormEditor ref="editor" v-model:definition="definition" v-model:next-question-sequence="nextQuestionSequence"
      :locale="locale" :issues="issues" :financial="financial" :financial-reference="context?.contextId"
      :saving="busy" :make-question-id="makeQuestionId" @save="save" @preview="openPreview" />
  </template>
  <dialog ref="discardDialog" aria-labelledby="production-discard-title" @cancel.prevent="resolveDiscard(false)">
    <h2 id="production-discard-title">{{ t('discardTitle') }}</h2>
    <p>{{ t('discardDescription') }}</p>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="resolveDiscard(true)">{{ t('discardConfirm') }}</gcds-button>
    </div>
  </dialog>
</template>


<style scoped>
.form-reference { font: var(--gcds-font-text-small); color: var(--gcds-text-secondary); margin-block: 0 var(--gcds-spacing-300); }
</style>

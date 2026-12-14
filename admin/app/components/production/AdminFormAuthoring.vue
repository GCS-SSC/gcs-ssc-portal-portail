<script setup lang="ts">
import { canonicalPagePath } from '../../../../shared/page-locales'
import AdminFormBuilder from './AdminFormBuilder.vue'
import { displayRecordId } from 'portal-portail-record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { createFormDefinition, validateDefinition } from '@gcs-ssc-portal-portail/forms'
import { agencyBusinessPath, productionId, productionRevision } from '~/domain/production'
import type { ContextRevision, FormRevision } from '~/domain/production'
import { formsCopy } from '../../../../shared/forms/forms-copy'
import { productionCopy } from '~/locales/production'
import type { DefinitionIssue, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import FormPreview from '../../../../shared/forms/components/FormPreview.vue'

const props = defineProps<{ agencyId: string; formId: string; initial?: FormRevision; context?: ContextRevision; writable: boolean }>()
const emit = defineEmits<{ saved: [form: FormRevision] }>()
const { locale, localePath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const forms = computed(() => formsCopy[locale.value])
const { busy, failure, staleBudget, run } = useAdminAction()
const definition = shallowRef<SurveyDefinition>(props.initial?.definition ?? { ...createFormDefinition(), pages: [], questions: [] })
const revision = ref(props.initial?.revision ?? 0)
const issues = shallowRef<DefinitionIssue[]>([])
const preview = shallowRef<SurveyDefinition>()
const previewLanguage = ref(locale.value)
const previewKey = computed(() => JSON.stringify([revision.value, definition.value]))
const feedback = useTemplateRef<HTMLElement>('feedback')
const editor = useTemplateRef<InstanceType<typeof AdminFormBuilder>>('editor')
const saved = ref(false)
const years = computed(() => props.context?.context.kind === 'agreement' ? props.context.context.financial : [])
const year = ref(years.value[0]?.fiscalYearId ?? '')
const financial = computed(() => years.value.find(item => item.fiscalYearId === year.value)?.balance)
const savedDefinition = ref(JSON.stringify(definition.value))
const dirty = computed(() => !!editor.value?.dirty || JSON.stringify(definition.value) !== savedDefinition.value)
const discardDialog = useTemplateRef<HTMLDialogElement>('discardDialog')
let decide: ((accepted: boolean) => void) | undefined

function guardDiscard(changed = dirty.value) {
  if (!changed && !busy.value) return true
  if (busy.value || decide) return false
  return new Promise<boolean>(resolve => {
    decide = resolve
    discardDialog.value?.showModal()
  })
}
onBeforeRouteLeave((to, from) => canonicalPagePath(to.path) === canonicalPagePath(from.path)
  && JSON.stringify(to.query) === JSON.stringify(from.query) ? true : guardDiscard())
onBeforeRouteUpdate((to, from) => to.path === from.path
  && to.query.agency === from.query.agency && to.query.context === from.query.context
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
  const result = validateDefinition(definition.value)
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
  ), snapshot)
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
    <AdminRequestError :code="failure" :stale-budget="staleBudget" />
    <p v-if="saved" role="status">{{ copy.formSaved }}</p>
  </div>
  <div v-if="preview && writable">
    <gcds-button button-role="secondary" :lang="locale" @gcdsClick="closePreview">{{ forms.configure }}</gcds-button>
  </div>
  <KeepAlive :key="previewKey">
    <FormPreview v-if="preview || !writable" v-model:language="previewLanguage" :definition="preview ?? definition" :revision-number="null" />
  </KeepAlive>
  <template v-if="!preview && writable">
    <AdminFormBuilder :agency-id="agencyId" ref="editor" :definition="definition" writable :guard="guardDiscard" :inert="busy"
      :library="{ agreement: context?.context.kind === 'agreement', issues, financial, financialReference: context?.contextId }"
      @update="definition = $event; saved = false; issues = []" @save="save" @preview="openPreview">
      <template #funding>
        <gcds-select v-if="years.length > 1" select-id="authoring-fiscal-year" name="fiscal-year" :label="copy.fiscalYear"
          :lang="locale" :value="year" validate-on="other" @gcdsChange="year = adminInput($event)">
          <option v-for="item in years" :key="item.fiscalYearId" :value="item.fiscalYearId">{{ item.balance.periodStart }} · {{ displayRecordId('fiscalYear', item.fiscalYearId) }}</option>
        </gcds-select>
        <p v-if="!financial">
          {{ copy.financialFieldPrerequisite }}
          <NuxtLink :to="localePath('/funding?view=catalogue&agency=' + encodeURIComponent(agencyId))">{{ copy.fundingCatalogueTitle }}</NuxtLink>
        </p>
      </template>
    </AdminFormBuilder>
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

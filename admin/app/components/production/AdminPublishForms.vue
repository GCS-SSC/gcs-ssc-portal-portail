<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import AdminPublicationRecipient from './AdminPublicationRecipient.vue'
import AdminRequestError from './AdminRequestError.vue'
import { agreementDraft, agreementLibrary, financialSubjects, removedSelections } from '~/domain/agreementPublication'
import type { AgreementSubject, FinancialSubject } from '~/domain/agreementPublication'
import { agencyBusinessPath, publicationStatus, publicationSubject } from '~/domain/production'
import type { ContextRevision, FormRevision, PortalOrganization, AgreementPublicationCommand, PublicationEntry, PublicationStatus } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{
  agencyId: string; record: ContextRevision; forms: FormRevision[]; organizations: PortalOrganization[]; publications: PublicationEntry[]; ready: boolean
}>()
const emit = defineEmits<{ refresh: [] }>()
const { locale, localePath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const { run, busy, failure } = useAdminAction()
const publishDialog = useTemplateRef<HTMLDialogElement>('publishDialog')
const organizationId = ref('')
const formId = ref('')
const subject = ref<AgreementSubject>('agreement')
const reviewed = shallowRef(agreementDraft(props.record, '', props.publications))
const pins = shallowRef(reviewed.value.pins)
const attempt = shallowRef<AgreementPublicationCommand>()
const result = shallowRef<PublicationStatus>()
const locked = computed(() => !props.ready || busy.value || Boolean(attempt.value))
let restarting = false
const recipient = computed(() => props.organizations.find(item => item.id === organizationId.value))
const selectedYears = reactive({ ...reviewed.value.years })
const unresolved = computed(() => financialSubjects.filter(item => selectedYears[item] === null))
const removals = computed(() => removedSelections(reviewed.value, pins.value, selectedYears))
const subjects = computed<AgreementSubject[]>(() => {
  return ['agreement', ...financialSubjects.filter(item => selectedYears[item])]
})
watch(subjects, available => {
  if (available.includes(subject.value)) return
  subject.value = 'agreement'
  formId.value = ''
})
const path = computed(() => `${agencyBusinessPath(props.agencyId)}/publications`)
const fiscalYears = computed(() => props.record.context.kind === 'agreement' ? props.record.context.financial : [])
const forecastCadence = ref<'monthly' | 'quarterly'>('monthly')
const pinRevision = ({ formId, revision }: FormRevision) => ({ formId, revision })
const bundles = computed<AgreementPublicationCommand['bundles']>(() => pins.value.agreement.length
  ? [{ subject: 'agreement', forms: pins.value.agreement.map(pinRevision) }] : [])
const financialWorkflows = computed(() => financialSubjects.flatMap(item => {
  const fiscalYearId = selectedYears[item]
  return fiscalYearId ? [{
    subject: item, fiscalYearId, cadence: item === 'forecast' ? forecastCadence.value : 'monthly' as const,
    questions: pins.value[item].map(form => ({
      ...pinRevision(form), ...(form.beforeAmounts && { beforeAmounts: true }),
    })),
  }] : []
}))
const financialSubject = computed(() => subject.value === 'claim' || subject.value === 'forecast' ? subject.value : undefined)
const canReview = computed(() => Boolean(bundles.value.length || financialWorkflows.value.length || unresolved.value.length
  || reviewed.value.distributed.length && removals.value.length))
const canPublish = computed(() => canReview.value && !unresolved.value.length && !locked.value)
const publishLabel = computed(() => financialWorkflows.value.length ? copy.value.publishFinancial : copy.value.publish)
const confirmationTitle = computed(() => financialWorkflows.value.length ? copy.value.confirmFinancial : copy.value.confirmPublish)
const pinLimit = computed(() => financialSubject.value ? 11 : 12)
const library = computed(() => agreementLibrary(props.forms))
const compatibleForms = computed(() => library.value.questionnaires.filter(form => !pins.value[subject.value].some(pin => pin.formId === form.formId)
  && (subject.value !== 'agreement' || !reviewed.value.distributed.some(pin => pin.formId === form.formId))))
function editorPath(id: string) {
  return localePath('/forms/' + id + '?agency=' + props.agencyId + '&context=' + props.record.contextId)
}
function selectRecipient(id: string) {
  failure.value = undefined
  organizationId.value = id
  subject.value = 'agreement'
  formId.value = ''
  const draft = agreementDraft(props.record, id, props.publications)
  reviewed.value = draft
  pins.value = draft.pins
  Object.assign(selectedYears, draft.years)
  forecastCadence.value = draft.forecastCadence
}
function unavailableYear(item: FinancialSubject) {
  if (reviewed.value.years[item] !== null) return
  const issued = reviewed.value.issuedBudgets[item]
  return [copy.value.unavailableYear, issued?.period, displayRecordId('fiscalYear', issued?.fiscalYearId)].filter(Boolean).join(' · ')
}
function selectYear(item: FinancialSubject, event: Event) {
  const value = adminInput(event)
  if (value === 'disabled') selectedYears[item] = ''
  else if (fiscalYears.value.some(year => year.fiscalYearId === value)) selectedYears[item] = value
}
function setForecastCadence(event: Event) {
  const value = adminInput(event)
  if (value === 'monthly' || value === 'quarterly') forecastCadence.value = value
}
function chooseSubject(event: Event) {
  const next = publicationSubject.safeParse(adminInput(event))
  if (!next.success || next.data === 'application' || !subjects.value.includes(next.data)) return
  subject.value = next.data
  formId.value = ''
}
function add() {
  const selected = compatibleForms.value.find(form => form.formId === formId.value)
  if (!recipient.value || !selected || pins.value[subject.value].length >= pinLimit.value) return
  pins.value = { ...pins.value, [subject.value]: [...pins.value[subject.value], selected] }
  formId.value = ''
}
function setPlacement(group: AgreementSubject, formId: string, event: Event) {
  const placement = adminInput(event)
  if (placement !== 'before' && placement !== 'after') return
  const beforeAmounts = placement === 'before'
  const updated = pins.value[group].map(form => form.formId === formId ? { ...form, beforeAmounts } : form)
  pins.value = { ...pins.value, [group]: updated.sort((left, right) => Number(Boolean(right.beforeAmounts)) - Number(Boolean(left.beforeAmounts))) }
}
function canMove(group: AgreementSubject, index: number, delta: -1 | 1) {
  const current = pins.value[group][index]
  const adjacent = pins.value[group][index + delta]
  return current && adjacent && Boolean(current.beforeAmounts) === Boolean(adjacent.beforeAmounts)
}
function updatePin(group: AgreementSubject, index: number, delta?: -1 | 1) {
  const next = pins.value[group].slice()
  const selected = next[index]
  if (!selected) return
  if (!delta) next.splice(index, 1)
  else {
    const other = next[index + delta]
    if (!other || !canMove(group, index, delta)) return
    next[index] = other
    next[index + delta] = selected
  }
  pins.value = { ...pins.value, [group]: next }
}
function recordResult(next: PublicationStatus | undefined) {
  if (next) {
    result.value = next
    emit('refresh')
  } else if (failure.value !== 'unavailable' && failure.value !== 'conflict' && failure.value !== 'publicationReviewRequired') {
    attempt.value = undefined
  }
}
async function publish() {
  publishDialog.value?.close()
  const selected = recipient.value
  if (props.record.context.kind !== 'agreement' || !selected || !canPublish.value) return
  const payload = { expectedHead: reviewed.value.expectedHead, organizationId: selected.id, contextId: props.record.contextId,
    contextRevision: props.record.revision, bundles: bundles.value,
    ...(financialWorkflows.value.length ? { financialWorkflows: financialWorkflows.value } : {}) }
  result.value = undefined
  attempt.value = undefined
  const next = await run(async () => {
    const command = { ...payload, publicationId: await allocateAdminRecordId(props.agencyId) }
    attempt.value = command
    return adminRequest(path.value, publicationStatus, { method: 'POST', body: command })
  })
  recordResult(next)
}
async function recover(action: 'retry' | 'check') {
  const command = attempt.value
  if (!command || busy.value) return
  const next = await run(() => action === 'retry'
    ? adminRequest(path.value, publicationStatus, { method: 'POST', body: command })
    : adminRequest(`${path.value}/${command.publicationId}`, publicationStatus))
  if (next || action === 'retry') recordResult(next)
}
function clear() {
  restarting = false
  result.value = undefined
  attempt.value = undefined
  selectRecipient('')
}
function startAnother() {
  if (busy.value || !props.ready) return
  if (result.value) return clear()
  restarting = true
  emit('refresh')
}
watch(() => props.publications, () => {
  if (failure.value === 'conflict' || restarting) clear()
})
</script>

<template>
  <gcds-details v-if="library.editOnly.length && !attempt" :details-title="copy.editFinancialForms" :lang="locale" :inert="locked">
    <p>{{ copy.financialFormsHint }}</p>
    <ul class="production-records">
      <li v-for="form in library.editOnly" :key="form.formId">
        <NuxtLink :to="editorPath(form.formId)">
          {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }} · {{ displayRecordId('form', form.formId) }}
        </NuxtLink>
      </li>
    </ul>
  </gcds-details>
  <h2>{{ fiscalYears.length ? copy.publishAgreement : copy.publish }}</h2>
  <p v-if="!organizations.length">{{ copy.noOrganizations }}</p>
  <div v-else class="production-form" :aria-busy="busy" :inert="locked">
    <AdminPublicationRecipient :organizations="organizations" :model-value="organizationId" :disabled="locked"
      @update:model-value="selectRecipient" />
    <form novalidate @submit.prevent.stop="recipient && canReview && !locked && publishDialog?.showModal()">
      <fieldset v-if="fiscalYears.length || unresolved.length" :key="organizationId">
        <legend>{{ copy.financialWorkflows }}</legend>
        <gcds-select v-for="item in financialSubjects" :key="item" :select-id="'publication-year-' + item"
          :name="'publication-year-' + item" :label="copy[item]" validate-on="other" :lang="locale"
          :default-value="unavailableYear(item)"
          :value="selectedYears[item] === '' ? 'disabled' : selectedYears[item] ?? ''"
          :disabled="!recipient || locked" @gcdsChange="selectYear(item, $event)">
          <option value="disabled">{{ copy.disabledWorkflow }}</option>
          <option v-for="year in fiscalYears" :key="year.fiscalYearId" :value="year.fiscalYearId">
            {{ year.balance.periodStart }} · {{ year.balance.currency }}
          </option>
        </gcds-select>
        <gcds-select v-if="selectedYears.forecast" select-id="publication-forecast-cadence" name="publication-forecast-cadence"
          :label="copy.forecastCadence" :lang="locale" :value="forecastCadence"
          :disabled="locked" validate-on="other" @gcdsChange="setForecastCadence">
          <option value="monthly">{{ copy.monthlyCadence }}</option>
          <option value="quarterly">{{ copy.quarterlyCadence }}</option>
        </gcds-select>
        <p v-for="item in unresolved" :key="item" role="alert">{{ copy[item] }} · {{ copy.resolveYear }}</p>
      </fieldset>
      <gcds-select v-if="subjects.length > 1" select-id="publication-subject" name="publication-subject" :label="copy.kind"
        validate-on="other" :lang="locale" :value="subject" :disabled="locked" @gcdsChange="chooseSubject">
        <option v-for="item in subjects" :key="item" :value="item">{{ copy[item] }}</option>
      </gcds-select>
      <gcds-select select-id="publication-form" name="publication-form" :label="financialSubject ? copy.optionalQuestionnaire : copy.selectForm"
        validate-on="other" :lang="locale" :value="formId" :disabled="locked" @gcdsChange="formId = adminInput($event)">
        <option value="">{{ copy.choose }}</option>
        <option v-for="form in compatibleForms" :key="form.formId" :value="form.formId">
          {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }} · {{ displayRecordId('form', form.formId) }}
        </option>
      </gcds-select>
      <NuxtLink v-if="formId && !attempt" :to="editorPath(formId)">{{ copy.editSelectedForm }}</NuxtLink>
      <div><gcds-button type="button" button-role="secondary" :lang="locale" :disabled="!recipient || !formId || pins[subject].length >= pinLimit || locked"
        @gcdsClick="add">{{ financialSubject ? copy.addQuestionnaire : copy.pinForm }}</gcds-button></div>
      <div v-for="item in subjects" :key="item">
        <template v-if="pins[item].length">
          <h3>{{ subjects.length > 1 ? copy[item] : copy.pinnedForms }}</h3>
          <ol class="production-records">
            <li v-for="(form, index) in pins[item]" :key="form.formId">
              {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }} · {{ displayRecordId('form', form.formId) }}
              <gcds-select v-if="item === 'claim' || item === 'forecast'" :select-id="'placement-' + item + '-' + form.formId"
                :name="'placement-' + item + '-' + form.formId" :label="copy.questionnairePlacement.replace('{title}', form.definition.title[locale])"
                validate-on="other" :lang="locale" :value="form.beforeAmounts ? 'before' : 'after'" :disabled="locked"
                @gcdsChange="setPlacement(item, form.formId, $event)">
                <option value="before">{{ copy.beforeAmounts }}</option>
                <option value="after">{{ copy.afterAmounts }}</option>
              </gcds-select>
              <div class="production-actions">
                <gcds-button v-if="canMove(item, index, -1)" size="small" type="button" button-role="secondary" :lang="locale" :disabled="locked"
                  @gcdsClick="updatePin(item, index, -1)">{{ copy.up }} · {{ form.definition.title[locale] }}</gcds-button>
                <gcds-button v-if="canMove(item, index, 1)" size="small" type="button" button-role="secondary" :lang="locale" :disabled="locked"
                  @gcdsClick="updatePin(item, index, 1)">{{ copy.down }} · {{ form.definition.title[locale] }}</gcds-button>
                <gcds-button size="small" type="button" button-role="secondary" :lang="locale" :disabled="locked"
                  @gcdsClick="updatePin(item, index)">{{ copy.remove }} · {{ form.definition.title[locale] }}</gcds-button>
              </div>
            </li>
          </ol>
        </template>
      </div>
      <p v-if="pins[subject].length >= pinLimit">{{ copy.countLimit }}</p>
      <p v-if="!canReview">{{ copy.emptyPins }}</p>
      <div v-if="!attempt"><gcds-button type="submit" :lang="locale" :disabled="!recipient || !canReview || busy">{{ publishLabel }}</gcds-button></div>
    </form>
  </div>
  <AdminRequestError :code="failure" />
  <gcds-button v-if="failure === 'conflict' && ready" button-role="secondary" :lang="locale" @gcdsClick="emit('refresh')">{{ copy.reload }}</gcds-button>
  <div v-else-if="attempt" :aria-busy="busy">
    <p v-if="!result && !busy && ready && failure !== 'publicationReviewRequired'" role="status">{{ copy.publicationUncertain }}</p>
    <p v-if="result" role="status">{{ copy.publicationConfirmed }}</p>
    <p>{{ displayRecordId('publication', attempt.publicationId) }}</p>
    <div v-if="(result || ready) && failure !== 'publicationReviewRequired'" class="production-actions">
      <gcds-button v-if="!result" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="recover('check')">{{ copy.checkPublication }}</gcds-button>
      <gcds-button v-if="!result" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="recover('retry')">{{ copy.retryPublication }}</gcds-button>
      <gcds-button button-role="secondary" :lang="locale" :disabled="busy || !ready" @gcdsClick="startAnother">{{ copy.newPublication }}</gcds-button>
    </div>
  </div>
  <dialog ref="publishDialog" aria-labelledby="publication-title">
    <div class="review-content">
      <h2 id="publication-title">{{ confirmationTitle }}</h2>
      <p>{{ copy.publishHint }}</p>
      <p>{{ record.context.title[locale] }} · {{ copy.revision }} {{ record.revision }}</p>
      <p v-if="recipient">{{ recipient.name }} · {{ displayRecordId('organization', recipient.id) }}</p>
      <ul v-if="financialWorkflows.length">
        <li v-for="workflow in financialWorkflows" :key="workflow.subject">
          {{ copy[workflow.subject] }} · {{ fiscalYears.find(year => year.fiscalYearId === workflow.fiscalYearId)?.balance.periodStart }}
          · {{ displayRecordId('fiscalYear', workflow.fiscalYearId) }}
          <span v-if="workflow.subject === 'forecast'"> · {{ forecastCadence === 'monthly' ? copy.monthlyCadence : copy.quarterlyCadence }}</span>
        </li>
      </ul>
      <template v-for="item in subjects" :key="item">
        <template v-if="pins[item].length && (item === 'agreement' || selectedYears[item])">
          <h3>{{ copy[item] }}</h3>
          <ol>
            <li v-for="form in pins[item]" :key="form.formId">
              {{ form.definition.title[locale] }} · <span class="reference">{{ copy.revision }} {{ form.revision }}</span>
              · <span class="reference">{{ displayRecordId('form', form.formId) }}</span>
              <span v-if="item === 'claim' || item === 'forecast'"> · {{ form.beforeAmounts ? copy.beforeAmounts : copy.afterAmounts }}</span>
            </li>
          </ol>
        </template>
      </template>
      <p v-for="item in unresolved" :key="item">{{ copy[item] }} · {{ unavailableYear(item) }} · {{ copy.resolveYear }}</p>
      <template v-if="reviewed.distributed.length">
        <h3>{{ copy.retainedForms }}</h3>
        <ul>
          <li v-for="item in reviewed.distributed" :key="item.formId">
            {{ item.definition.title[locale] }} · {{ copy.revision }} {{ item.revision }} · {{ displayRecordId('form', item.formId) }}
          </li>
        </ul>
      </template>
      <template v-if="removals.length">
        <h3>{{ copy.removedSelections }}</h3>
        <ul>
          <li v-for="entry in removals" :key="entry.subject + '-' + entry.form?.formId">
            {{ copy[entry.subject] }}<span v-if="entry.form">
              · {{ entry.form.definition.title[locale] }} · <span class="reference">{{ copy.revision }} {{ entry.form.revision }}</span>
              · <span class="reference">{{ displayRecordId('form', entry.form.formId) }}</span>
            </span>
            <span v-else-if="entry.period"> · {{ entry.period }}</span>
            <span v-if="entry.fiscalYearId"> · {{ displayRecordId('fiscalYear', entry.fiscalYearId) }}</span>
          </li>
        </ul>
      </template>
    </div>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="publishDialog?.close()">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" :disabled="!canPublish" @gcdsClick="publish">{{ publishLabel }}</gcds-button>
    </div>
  </dialog>
</template>

<style scoped>
.reference { display: inline-block; max-inline-size: 100%; overflow-wrap: anywhere; }
form { display: grid; grid-template-columns: inherit; gap: inherit; }
gcds-details { display: block; margin-block-start: var(--gcds-spacing-200); }
@media (width < 36rem) {
  .review-content > p { margin-block: var(--gcds-spacing-100); }
  .review-content h3, .dialog-actions { margin-block-start: var(--gcds-spacing-200); }
}
@media (min-height: 30rem) {
  dialog[open] { display: flex; flex-direction: column; }
  .review-content { overflow-y: auto; min-block-size: 0; }
  .review-content > :last-child { margin-block-end: 0; }
  .dialog-actions { flex-shrink: 0; }
}
</style>

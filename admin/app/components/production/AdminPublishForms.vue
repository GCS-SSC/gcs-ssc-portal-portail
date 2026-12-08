<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { agencyBusinessPath, publicationStatus, publicationSubject } from '~/domain/production'
import type { ContextRevision, FormRevision, LinkRevision, PortalOrganization, PublicationCommand, PublicationEntry, PublicationStatus, PublicationSubject } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{
  agencyId: string; record: ContextRevision; forms: FormRevision[]; links: LinkRevision[]; organizations: PortalOrganization[]; publications: PublicationEntry[]
}>()
const emit = defineEmits<{ published: [] }>()
const { locale, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const { run, busy, failure } = useAdminAction()
const publishDialog = useTemplateRef<HTMLDialogElement>('publishDialog')
const linkId = ref('')
const formId = ref('')
const subject = ref<PublicationSubject>(props.record.context.kind === 'opportunity' ? 'application' : 'agreement')
type Questionnaire = FormRevision & { beforeAmounts?: boolean }
const pins = shallowRef<Record<PublicationSubject, Questionnaire[]>>({ agreement: [], claim: [], forecast: [], application: [] })
const attempt = shallowRef<PublicationCommand>()
const result = shallowRef<PublicationStatus>()
const links = computed(() => props.links.filter(link => link.active))
const link = computed(() => links.value.find(item => item.id === linkId.value))
const financialSubjects = ['claim', 'forecast'] as const
const selectedYears = reactive({ claim: '', forecast: '' })
const subjects = computed<PublicationSubject[]>(() => {
  if (props.record.context.kind === 'opportunity') return ['application']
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
const bundles = computed<PublicationCommand['bundles']>(() => (['agreement', 'application'] as const)
  .flatMap(item => pins.value[item].length ? [{ subject: item, forms: pins.value[item].map(pinRevision) }] : []))
const financialWorkflows = computed(() => financialSubjects.flatMap(item => selectedYears[item] ? [{
  subject: item, fiscalYearId: selectedYears[item], cadence: item === 'forecast' ? forecastCadence.value : 'monthly' as const,
  questions: pins.value[item].map(form => ({
    ...pinRevision(form), ...(form.beforeAmounts && { beforeAmounts: true }),
  })),
}] : []))
const financialSubject = computed(() => subject.value === 'claim' || subject.value === 'forecast' ? subject.value : undefined)
const canPublish = computed(() => Boolean(bundles.value.length || financialWorkflows.value.length))
const publishLabel = computed(() => financialWorkflows.value.length ? copy.value.publishFinancial : copy.value.publish)
const confirmationTitle = computed(() => financialWorkflows.value.length ? copy.value.confirmFinancial : copy.value.confirmPublish)
const pinLimit = computed(() => financialSubject.value ? 11 : 12)
const compatibleForms = computed(() => props.forms.filter(form => !pins.value[subject.value].some(pin => pin.formId === form.formId)
  && form.definition.questions.every(question => question.type !== 'claim' && question.type !== 'forecast')))
function selectLink(event: Event) {
  linkId.value = adminInput(event)
  const current = props.publications.find(item => item.deliveredAt && item.payload.link.active
    && item.payload.link.id === linkId.value && item.payload.link.revision === link.value?.revision)
  forecastCadence.value = 'monthly'
  for (const item of financialSubjects) {
    const bundle = current?.payload.bundles.find(group => group.subject === item)
    const entry = bundle?.forms.find(form => form.formId === 'agreement-' + item)
    const field = entry?.definition.questions.find(question => question.type === item)
    const config = field?.type === 'claim' || field?.type === 'forecast' ? field.config : undefined
    const year = fiscalYears.value.find(candidate => candidate.balance.periodStart === config?.periodStart
      && candidate.balance.currency === config.currency)
    selectedYears[item] = year?.fiscalYearId ?? ''
    const forms = bundle?.forms ?? []
    pins.value = { ...pins.value, [item]: entry ? forms.flatMap((form, index) =>
      form === entry || form.formId.startsWith('gcs-section-') ? []
        : [{ ...form, beforeAmounts: index < forms.indexOf(entry) }]) : [] }
    if (item === 'forecast' && config?.cadence) forecastCadence.value = config.cadence
  }
}
function setForecastCadence(event: Event) {
  const value = adminInput(event)
  if (value === 'monthly' || value === 'quarterly') forecastCadence.value = value
}
function chooseSubject(event: Event) {
  const next = publicationSubject.safeParse(adminInput(event))
  if (!next.success || !subjects.value.includes(next.data)) return
  subject.value = next.data
  formId.value = ''
}
function organizationName(id: string) {
  return props.organizations.find(organization => organization.id === id)?.name ?? displayRecordId('organization', id)
}
function add() {
  const selected = compatibleForms.value.find(form => form.formId === formId.value)
  if (!selected || pins.value[subject.value].length >= pinLimit.value) return
  pins.value = { ...pins.value, [subject.value]: [...pins.value[subject.value], selected] }
  formId.value = ''
}
function setPlacement(group: PublicationSubject, formId: string, event: Event) {
  const placement = adminInput(event)
  if (placement !== 'before' && placement !== 'after') return
  const beforeAmounts = placement === 'before'
  const updated = pins.value[group].map(form => form.formId === formId ? { ...form, beforeAmounts } : form)
  pins.value = { ...pins.value, [group]: updated.sort((left, right) => Number(Boolean(right.beforeAmounts)) - Number(Boolean(left.beforeAmounts))) }
}
function canMove(group: PublicationSubject, index: number, delta: -1 | 1) {
  const current = pins.value[group][index]
  const adjacent = pins.value[group][index + delta]
  return current && adjacent && Boolean(current.beforeAmounts) === Boolean(adjacent.beforeAmounts)
}
function updatePin(group: PublicationSubject, index: number, delta?: -1 | 1) {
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
function recordResult(next: PublicationStatus) {
  result.value = next
  emit('published')
}
async function create(command: PublicationCommand) {
  const next = await run(() => adminRequest(path.value, publicationStatus, { method: 'POST', body: command }))
  if (next) recordResult(next)
}
async function publish() {
  publishDialog.value?.close()
  const selected = link.value
  if (!selected || !canPublish.value || busy.value) return
  const payload = { linkId: selected.id, linkRevision: selected.revision,
    contextRevision: props.record.revision, bundles: bundles.value,
    ...(financialWorkflows.value.length ? { financialWorkflows: financialWorkflows.value } : {}) }
  result.value = undefined
  attempt.value = undefined
  const next = await run(async () => {
    const command = { ...payload, publicationId: await allocateAdminRecordId(props.agencyId) }
    attempt.value = command
    return adminRequest(path.value, publicationStatus, { method: 'POST', body: command })
  })
  if (next) recordResult(next)
}
async function recover(retry: boolean) {
  const command = attempt.value
  if (!command || busy.value) return
  const endpoint = `${path.value}/${command.publicationId}`
  const next = await run(() => adminRequest(endpoint, publicationStatus, retry ? { method: 'POST', body: {} } : undefined))
  if (next) recordResult(next)
  else if (retry && failure.value === 'missing') await create(command)
}
function clear() {
  result.value = undefined
  attempt.value = undefined
  failure.value = undefined
}
</script>

<template>
  <h2>{{ fiscalYears.length ? copy.publishAgreement : copy.publish }}</h2>
  <p v-if="!links.length">{{ copy.noActiveLinks }}</p>
  <form v-else class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="publishDialog?.showModal()">
    <gcds-select select-id="publication-link" name="publication-link" :label="copy.selectLink" required
      validate-on="other" :lang="locale" :value="linkId" :disabled="Boolean(attempt)" @gcdsChange="selectLink">
      <option value="">{{ copy.choose }}</option>
      <option v-for="item in links" :key="item.id" :value="item.id">
        {{ organizationName(item.organizationId) }} · {{ displayRecordId('proponent', item.proponentId) }} · {{ copy.revision }} {{ item.revision }}
      </option>
    </gcds-select>
    <fieldset v-if="fiscalYears.length">
      <legend>{{ copy.financialWorkflows }}</legend>
      <gcds-select v-for="item in financialSubjects" :key="item" :select-id="'publication-year-' + item"
        :name="'publication-year-' + item" :label="copy[item]" validate-on="other" :lang="locale"
        :value="selectedYears[item]" :disabled="!link || Boolean(attempt)" @gcdsChange="selectedYears[item] = adminInput($event)">
        <option value="">{{ copy.disabledWorkflow }}</option>
        <option v-for="year in fiscalYears" :key="year.fiscalYearId" :value="year.fiscalYearId">
          {{ year.balance.periodStart }} · {{ year.balance.currency }}
        </option>
      </gcds-select>
      <gcds-select v-if="selectedYears.forecast" select-id="publication-forecast-cadence" name="publication-forecast-cadence"
        :label="copy.forecastCadence" :lang="locale" :value="forecastCadence"
        :disabled="Boolean(attempt)" validate-on="other" @gcdsChange="setForecastCadence">
        <option value="monthly">{{ copy.monthlyCadence }}</option>
        <option value="quarterly">{{ copy.quarterlyCadence }}</option>
      </gcds-select>
    </fieldset>
    <gcds-select v-if="subjects.length > 1" select-id="publication-subject" name="publication-subject" :label="copy.kind"
      validate-on="other" :lang="locale" :value="subject" :disabled="Boolean(attempt)" @gcdsChange="chooseSubject">
      <option v-for="item in subjects" :key="item" :value="item">{{ copy[item] }}</option>
    </gcds-select>
    <gcds-select select-id="publication-form" name="publication-form" :label="financialSubject ? copy.optionalQuestionnaire : copy.selectForm"
      validate-on="other" :lang="locale" :value="formId" :disabled="Boolean(attempt)" @gcdsChange="formId = adminInput($event)">
      <option value="">{{ copy.choose }}</option>
      <option v-for="form in compatibleForms" :key="form.formId" :value="form.formId">
        {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }} · {{ displayRecordId('form', form.formId) }}
      </option>
    </gcds-select>
    <div><gcds-button type="button" button-role="secondary" :lang="locale" :disabled="!formId || pins[subject].length >= pinLimit || Boolean(attempt)"
      @gcdsClick="add">{{ financialSubject ? copy.addQuestionnaire : copy.pinForm }}</gcds-button></div>
    <div v-for="item in subjects" :key="item">
      <template v-if="pins[item].length">
        <h3>{{ subjects.length > 1 ? copy[item] : copy.pinnedForms }}</h3>
        <ol class="production-records">
          <li v-for="(form, index) in pins[item]" :key="form.formId">
            {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }} · {{ displayRecordId('form', form.formId) }}
            <gcds-select v-if="item === 'claim' || item === 'forecast'" :select-id="'placement-' + item + '-' + form.formId"
              :name="'placement-' + item + '-' + form.formId" :label="copy.questionnairePlacement.replace('{title}', form.definition.title[locale])"
              validate-on="other" :lang="locale" :value="form.beforeAmounts ? 'before' : 'after'" :disabled="Boolean(attempt)"
              @gcdsChange="setPlacement(item, form.formId, $event)">
              <option value="before">{{ copy.beforeAmounts }}</option>
              <option value="after">{{ copy.afterAmounts }}</option>
            </gcds-select>
            <div class="production-actions">
              <gcds-button v-if="canMove(item, index, -1)" size="small" type="button" button-role="secondary" :lang="locale" :disabled="Boolean(attempt)"
                @gcdsClick="updatePin(item, index, -1)">{{ copy.up }} · {{ form.definition.title[locale] }}</gcds-button>
              <gcds-button v-if="canMove(item, index, 1)" size="small" type="button" button-role="secondary" :lang="locale" :disabled="Boolean(attempt)"
                @gcdsClick="updatePin(item, index, 1)">{{ copy.down }} · {{ form.definition.title[locale] }}</gcds-button>
              <gcds-button size="small" type="button" button-role="secondary" :lang="locale" :disabled="Boolean(attempt)"
                @gcdsClick="updatePin(item, index)">{{ copy.remove }} · {{ form.definition.title[locale] }}</gcds-button>
            </div>
          </li>
        </ol>
      </template>
    </div>
    <p v-if="pins[subject].length >= pinLimit">{{ copy.countLimit }}</p>
    <p v-if="!canPublish">{{ copy.emptyPins }}</p>
    <div v-if="!attempt"><gcds-button type="submit" :lang="locale" :disabled="!link || !canPublish || busy">{{ publishLabel }}</gcds-button></div>
  </form>
  <div v-if="attempt" :aria-busy="busy">
    <AdminRequestError :code="failure" />
    <p v-if="!result && !busy" role="status">{{ copy.publicationUncertain }}</p>
    <p v-if="result" role="status">{{ copy[result.status === 'published' ? 'publicationDelivered' : result.status === 'superseded' ? 'publicationSuperseded' : 'publicationPending'] }}</p>
    <p>{{ displayRecordId('publication', attempt.publicationId) }}</p>
    <div class="production-actions">
      <gcds-button button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="recover(false)">{{ copy.checkPublication }}</gcds-button>
      <gcds-button v-if="result?.status !== 'published'" button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="recover(true)">{{ copy.retryPublication }}</gcds-button>
      <gcds-button button-role="secondary" :lang="locale" :disabled="busy" @gcdsClick="clear">{{ copy.newPublication }}</gcds-button>
    </div>
  </div>
  <dialog ref="publishDialog" aria-labelledby="publication-title">
    <h2 id="publication-title">{{ confirmationTitle }}</h2>
    <p>{{ copy.publishHint }}</p>
    <p>{{ record.context.title[locale] }} · {{ copy.revision }} {{ record.revision }}</p>
    <p v-if="link">{{ organizationName(link.organizationId) }} · {{ copy.revision }} {{ link.revision }}</p>
    <ul v-if="financialWorkflows.length">
      <li v-for="workflow in financialWorkflows" :key="workflow.subject">
        {{ copy[workflow.subject] }} · {{ fiscalYears.find(year => year.fiscalYearId === workflow.fiscalYearId)?.balance.periodStart }}
      </li>
    </ul>
    <template v-for="item in subjects" :key="item">
      <template v-if="pins[item].length && (item === 'agreement' || item === 'application' || selectedYears[item])">
        <h3>{{ copy[item] }}</h3>
        <ol>
          <li v-for="form in pins[item]" :key="form.formId">
            {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }}
            <span v-if="item === 'claim' || item === 'forecast'"> · {{ form.beforeAmounts ? copy.beforeAmounts : copy.afterAmounts }}</span>
          </li>
        </ol>
      </template>
    </template>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="publishDialog?.close()">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" @gcdsClick="publish">{{ publishLabel }}</gcds-button>
    </div>
  </dialog>
</template>

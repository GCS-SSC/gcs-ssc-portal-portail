<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { agencyBusinessPath, publicationStatus, publicationSubject } from '~/domain/production'
import type { ContextRevision, FormRevision, LinkRevision, PortalOrganization, PublicationCommand, PublicationStatus, PublicationSubject } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{
  agencyId: string; record: ContextRevision; forms: FormRevision[]; links: LinkRevision[]; organizations: PortalOrganization[]
}>()
const emit = defineEmits<{ published: [] }>()
const { locale, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const { run, busy, failure } = useAdminAction()
const publishDialog = useTemplateRef<HTMLDialogElement>('publishDialog')
const linkId = ref('')
const formId = ref('')
const subject = ref<PublicationSubject>(props.record.context.kind === 'opportunity' ? 'application' : 'agreement')
const pins = shallowRef<Record<PublicationSubject, FormRevision[]>>({ agreement: [], claim: [], forecast: [], application: [] })
const attempt = shallowRef<PublicationCommand>()
const result = shallowRef<PublicationStatus>()
const links = computed(() => props.links.filter(link => link.active))
const link = computed(() => links.value.find(item => item.id === linkId.value))
const subjects = computed<PublicationSubject[]>(() => {
  if (props.record.context.kind === 'opportunity') return ['application']
  return props.record.context.financial.length ? ['agreement', 'claim', 'forecast'] : ['agreement']
})
const path = computed(() => `${agencyBusinessPath(props.agencyId)}/publications`)
const bundles = computed(() => subjects.value.flatMap(item => pins.value[item].length ? [{
  subject: item, forms: pins.value[item].map(({ formId, revision }) => ({ formId, revision })),
}] : []))
const compatibleForms = computed(() => props.forms.filter(form => !pins.value[subject.value].some(pin => pin.formId === form.formId)
  && form.definition.questions.every(question => {
    if (question.type !== 'claim' && question.type !== 'forecast') return true
    if (subject.value !== question.type || props.record.context.kind !== 'agreement') return false
    return props.record.context.financial.some(year => year.balance.periodStart === question.config.periodStart && year.balance.currency === question.config.currency)
  })))

const validFinancialBundles = computed(() => bundles.value.every(bundle => {
  if (bundle.subject !== 'claim' && bundle.subject !== 'forecast') return true
  return pins.value[bundle.subject].reduce((count, pin) => count + pin.definition.questions.filter(question => question.type === bundle.subject).length, 0) === 1
}))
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
  if (!selected || pins.value[subject.value].length >= 12) return
  pins.value = { ...pins.value, [subject.value]: [...pins.value[subject.value], selected] }
  formId.value = ''
}
function updatePin(group: PublicationSubject, index: number, delta?: -1 | 1) {
  const next = pins.value[group].slice()
  const selected = next[index]
  if (!selected) return
  if (!delta) next.splice(index, 1)
  else {
    const other = next[index + delta]
    if (!other) return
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
  if (!selected || !bundles.value.length || !validFinancialBundles.value || busy.value) return
  const payload = { linkId: selected.id, linkRevision: selected.revision,
    contextRevision: props.record.revision, bundles: bundles.value }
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
  <h2>{{ copy.publish }}</h2>
  <p v-if="!links.length">{{ copy.noActiveLinks }}</p>
  <form v-else class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="publishDialog?.showModal()">
    <gcds-select select-id="publication-link" name="publication-link" :label="copy.selectLink" required
      validate-on="other" :lang="locale" :value="linkId" :disabled="Boolean(attempt)" @gcdsChange="linkId = adminInput($event)">
      <option value="">{{ copy.choose }}</option>
      <option v-for="item in links" :key="item.id" :value="item.id">
        {{ organizationName(item.organizationId) }} · {{ displayRecordId('proponent', item.proponentId) }} · {{ copy.revision }} {{ item.revision }}
      </option>
    </gcds-select>
    <gcds-select v-if="subjects.length > 1" select-id="publication-subject" name="publication-subject" :label="copy.kind"
      validate-on="other" :lang="locale" :value="subject" :disabled="Boolean(attempt)" @gcdsChange="chooseSubject">
      <option v-for="item in subjects" :key="item" :value="item">{{ copy[item] }}</option>
    </gcds-select>
    <gcds-select select-id="publication-form" name="publication-form" :label="copy.selectForm"
      validate-on="other" :lang="locale" :value="formId" :disabled="Boolean(attempt)" @gcdsChange="formId = adminInput($event)">
      <option value="">{{ copy.choose }}</option>
      <option v-for="form in compatibleForms" :key="form.formId" :value="form.formId">
        {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }} · {{ displayRecordId('form', form.formId) }}
      </option>
    </gcds-select>
    <div><gcds-button type="button" button-role="secondary" :lang="locale" :disabled="!formId || pins[subject].length >= 12 || Boolean(attempt)"
      @gcdsClick="add">{{ copy.pinForm }}</gcds-button></div>
    <div v-for="item in subjects" :key="item">
      <template v-if="pins[item].length">
        <h3>{{ subjects.length > 1 ? copy[item] : copy.pinnedForms }}</h3>
        <ol class="production-records">
          <li v-for="(form, index) in pins[item]" :key="form.formId">
            {{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }} · {{ displayRecordId('form', form.formId) }}
            <div class="production-actions">
              <gcds-button v-if="index > 0" size="small" type="button" button-role="secondary" :lang="locale" :disabled="Boolean(attempt)"
                @gcdsClick="updatePin(item, index, -1)">{{ copy.up }} · {{ form.definition.title[locale] }}</gcds-button>
              <gcds-button v-if="index + 1 < pins[item].length" size="small" type="button" button-role="secondary" :lang="locale" :disabled="Boolean(attempt)"
                @gcdsClick="updatePin(item, index, 1)">{{ copy.down }} · {{ form.definition.title[locale] }}</gcds-button>
              <gcds-button size="small" type="button" button-role="secondary" :lang="locale" :disabled="Boolean(attempt)"
                @gcdsClick="updatePin(item, index)">{{ copy.remove }} · {{ form.definition.title[locale] }}</gcds-button>
            </div>
          </li>
        </ol>
      </template>
    </div>
    <p v-if="pins[subject].length >= 12">{{ copy.countLimit }}</p>
    <p v-if="!bundles.length">{{ copy.emptyPins }}</p>
    <p v-else-if="!validFinancialBundles">{{ copy.financialBundleRule }}</p>
    <div v-if="!attempt"><gcds-button type="submit" :lang="locale" :disabled="!link || !bundles.length || !validFinancialBundles || busy">{{ copy.publish }}</gcds-button></div>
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
    <h2 id="publication-title">{{ copy.confirmPublish }}</h2>
    <p>{{ copy.publishHint }}</p>
    <p>{{ record.context.title[locale] }} · {{ copy.revision }} {{ record.revision }}</p>
    <p v-if="link">{{ organizationName(link.organizationId) }} · {{ copy.revision }} {{ link.revision }}</p>
    <template v-for="item in subjects" :key="item">
      <template v-if="pins[item].length">
        <h3>{{ copy[item] }}</h3>
        <ol>
          <li v-for="form in pins[item]" :key="form.formId">{{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }}</li>
        </ol>
      </template>
    </template>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="publishDialog?.close()">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" @gcdsClick="publish">{{ copy.publish }}</gcds-button>
    </div>
  </dialog>
</template>

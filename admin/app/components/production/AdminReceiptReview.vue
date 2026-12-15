<script setup lang="ts">
import { reportCheckValue } from '~/domain/opportunityReports'
import { displayRecordId } from 'portal-portail-record-ids'
import SurveyRenderer from '../../../../shared/forms/components/SurveyRenderer.vue'
import { agencyBusinessPath } from '~/domain/production'
import { receiptDetail, receiptReference, receiptSummary, reconcileStatus, reviewedDefinition, statusChange } from '~/domain/receiptReview'
import type { ReceiptDetail, ReceiptSummary, StatusChange } from '~/domain/receiptReview'
import { statusColours, submissionStatus } from '~/domain/submission-status'
import { reportCopy } from '~/locales/opportunityReports'
import { productionCopy } from '~/locales/production'
import AdminReceiptSummary from './AdminReceiptSummary.vue'

const props = defineProps<{ agencyId: string; receipt: ReceiptSummary }>()
const emit = defineEmits<{ dismiss: []; reload: []; update: [receipt: ReceiptSummary, saved: boolean] }>()
const { locale, localePath, t } = useLocale()
const label = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const common = computed(() => productionCopy[locale.value])
const checks = computed(() => reportCopy[locale.value])
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const feedback = useTemplateRef<HTMLElement>('feedback')
const heading = useTemplateRef<HTMLElement>('heading')
const path = agencyBusinessPath(props.agencyId) + '/submissions/'
const { busy, failure, run } = useAdminAction()
const detail = shallowRef<ReceiptDetail>()
const items = computed(() => detail.value?.items.map(item => ({ ...item, definition: reviewedDefinition(item) })))
const uncertain = shallowRef<StatusChange>()
const saving = ref(false)
const retry = ref(false)
const stale = computed(() => failure.value === 'conflict' || failure.value === 'missing')
const denied = computed(() => failure.value === 'expired' || failure.value === 'forbidden')
const statusLabel = reactive({ en: '', fr: '' })
const statusColour = ref('neutral')
const statusTerminal = ref(false)
const colourLabels = {
  neutral: { en: 'Neutral', fr: 'Neutre' }, blue: { en: 'Blue', fr: 'Bleu' },
  green: { en: 'Green', fr: 'Vert' }, amber: { en: 'Amber', fr: 'Ambre' }, red: { en: 'Red', fr: 'Rouge' },
}
const edited = computed(() => submissionStatus.safeParse({
  label: statusLabel, colour: statusColour.value, terminal: statusTerminal.value,
}).data)

function dismiss() {
  if (saving.value) return
  dialog.value?.close()
  emit('dismiss')
}

function saved(receipt: ReceiptSummary) {
  dialog.value?.close()
  emit('update', receiptSummary.parse(receipt), true)
}

async function focusFeedback() {
  await nextTick()
  feedback.value?.focus()
}

async function load() {
  const { id, revision } = props.receipt
  const result = await run(() => adminRequest(path + id + '?revision=' + revision, receiptDetail))
  if (!dialog.value?.open) return
  if (!result) return focusFeedback()
  if (result.id !== id || result.revision !== revision || result.subject !== props.receipt.subject
    || result.organizationId !== props.receipt.organizationId || result.contextId !== props.receipt.contextId) {
    failure.value = 'conflict'
    return focusFeedback()
  }
  const pending = uncertain.value
  if (pending) {
    const outcome = reconcileStatus(pending, result)
    if (outcome === 'saved') return saved(result)
    uncertain.value = undefined
    if (outcome === 'changed') {
      failure.value = 'conflict'
      return focusFeedback()
    }
    retry.value = true
  } else {
    Object.assign(statusLabel, result.status?.label ?? { en: '', fr: '' })
    statusColour.value = result.status?.colour ?? 'neutral'
    statusTerminal.value = result.status?.terminal ?? false
  }
  detail.value = result
  emit('update', receiptSummary.parse(result), false)
  if (retry.value) await focusFeedback()
  else heading.value?.focus()
}

async function saveStatus() {
  const receipt = detail.value
  const status = edited.value
  if (!receipt || !status || busy.value || uncertain.value || stale.value || denied.value || receipt.submissionState !== 'submitted') return
  const body = {
    submissionId: receipt.id, revision: receipt.revision, expectedSequence: receipt.sequence, expectedStatus: receipt.status, status,
  }
  saving.value = true
  retry.value = false
  const result = await run(() => adminRequest(path + 'status', statusChange, { method: 'POST', body, timeout: 10_000 }))
  saving.value = false
  if (!dialog.value?.open) return
  if (result) return saved({ ...receipt, status: result.status, terminal: result.status.terminal })
  if (failure.value === 'unavailable') {
    uncertain.value = body
    return load()
  }
  await focusFeedback()
}

onMounted(() => {
  dialog.value?.showModal()
  void load()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="submission-review-title" @cancel.prevent="dismiss">
    <h2 id="submission-review-title" ref="heading" tabindex="-1" autofocus>
      {{ receipt.itemCount === 1 ? receipt.firstTitle[locale] : label('Review submission', 'Examiner la soumission') }} · {{ receiptReference(receipt) }}
    </h2>
    <AdminReceiptSummary :receipt="detail ?? receipt" in-dialog />
    <p v-if="busy" role="status">{{ label('Working…', 'Traitement en cours…') }}</p>
    <div v-if="failure || retry" ref="feedback" role="alert" tabindex="-1">
      <p v-if="stale">{{ label('This submission has changed. Reload submissions and review it again.',
        'Cette soumission a changé. Rechargez les soumissions et examinez-la de nouveau.') }}</p>
      <p v-else-if="retry">{{ label('The status is unchanged. You can try saving again.',
        'Le statut est inchangé. Vous pouvez réessayer de l’enregistrer.') }}</p>
      <p v-else-if="uncertain && !denied">{{ label('The save could not be confirmed. Check the current status before retrying.',
        'L’enregistrement n’a pas pu être confirmé. Vérifiez le statut actuel avant de réessayer.') }}</p>
      <p v-else-if="failure">{{ common[failure] }}</p>
      <NuxtLink v-if="failure === 'expired'" :to="localePath('/')">{{ t('signIn') }}</NuxtLink>
    </div>
    <gcds-button v-if="stale" :lang="locale" @gcdsClick="emit('reload')">
      {{ label('Reload submissions', 'Recharger les soumissions') }}
    </gcds-button>
    <gcds-button v-else-if="failure && !denied && (!detail || uncertain)" :lang="locale" @gcdsClick="load">
      {{ uncertain ? label('Check status', 'Vérifier le statut') : common.retry }}
    </gcds-button>
    <template v-if="detail && !stale && !denied">
      <template v-if="detail.subject === 'application' && detail.applicationChecks">
        <h3>{{ label('Application checks', 'Vérifications de la demande') }}</h3>
        <p v-if="detail.eligibility">{{ detail.eligibility[locale] }}</p>
        <dl class="production-meta">
          <template v-for="(value, key) in detail.applicationChecks" :key="key">
            <dt>{{ key === 'amountCents' ? label('Amount requested (CAD)', 'Montant demandé (CAD)') : checks[key] }}</dt>
            <dd v-if="value !== undefined">{{ reportCheckValue(value, locale) }}</dd>
          </template>
        </dl>
      </template>
      <section v-for="(item, index) in items" :key="item.itemId">
        <h3>{{ index + 1 }}. {{ item.definition.title[locale] }}</h3>
        <p>{{ displayRecordId('form', item.formId) }} · {{ common.revision }} {{ item.formRevision }}</p>
        <p v-if="item.balanceContext">{{ label('Fiscal year', 'Exercice financier') }} ·
          {{ displayRecordId('fiscalYear', item.balanceContext.fiscalYearId) }} · {{ item.balanceContext.balance.periodStart }}</p>
        <SurveyRenderer :definition="item.definition" :locale="locale" :model-value="item.answers" readonly show-attachment-types />
      </section>
      <form v-if="detail.submissionState === 'submitted' && !uncertain" class="production-form" novalidate
        :inert="busy" :aria-busy="busy" @submit.prevent.stop="saveStatus">
        <h3>{{ label('Status for the entire submission', 'Statut de la soumission complète') }}</h3>
        <gcds-input v-for="language in (['en', 'fr'] as const)" :key="language" :input-id="'submission-status-' + language"
          :name="'status-' + language" :label="language === 'en' ? label('English status label', 'Libellé du statut en anglais') : label('French status label', 'Libellé du statut en français')"
          :lang="locale" :value="statusLabel[language]" required maxlength="120" validate-on="other"
          :disabled="busy" @gcdsInput="statusLabel[language] = adminInput($event)" />
        <gcds-select select-id="submission-status-colour" name="colour" :label="label('Badge colour', 'Couleur du badge')"
          :value="statusColour" :lang="locale" validate-on="other" :disabled="busy" @gcdsChange="statusColour = adminInput($event)">
          <option v-for="colour in statusColours" :key="colour" :value="colour">{{ colourLabels[colour][locale] }}</option>
        </gcds-select>
        <gcds-select select-id="submission-status-terminal" name="terminal" :label="label('Terminal status', 'Statut final')"
          :value="String(statusTerminal)" :lang="locale" validate-on="other" :disabled="busy" @gcdsChange="statusTerminal = adminInput($event) === 'true'">
          <option value="false">{{ label('No', 'Non') }}</option>
          <option value="true">{{ label('Yes', 'Oui') }}</option>
        </gcds-select>
        <gcds-button type="submit" :lang="locale" :disabled="busy || !edited">{{ label('Save status', 'Enregistrer le statut') }}</gcds-button>
      </form>
    </template>
    <div class="dialog-actions">
      <gcds-button :lang="locale" button-role="secondary" :disabled="saving" @gcdsClick="dismiss">{{ t('cancel') }}</gcds-button>
    </div>
  </dialog>
</template>

<style scoped>
dialog { width: min(62rem, calc(100vw - 2rem)); overflow-wrap: anywhere; }
section { margin-block: var(--gcds-spacing-500); }
</style>

<script setup lang="ts">
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { agreements } from '~/fixtures/agreements'
import { notificationAgreement } from '~/fixtures/notifications'
import type { ClaimExpenseDraft } from '~/preview/claim'
import { claimPreview, claimProgress, claimResponse, claimTitle, formatClaimTitle, linkedClaims } from '~/preview/claim'

definePageMeta({ designPreview: { options: claimPreview } })

const route = useRoute()
const router = useRouter()
const { locale, portalPath } = usePortalLocale()
const { resolve: resolveNotification } = usePortalNotifications()
const { active, select } = usePortalPreview()
const agreement = computed(() => agreements.find(item => item.id === readRouteId('agreement', route.params.id)))
const scenario = computed(() => claimPreview.find(item => item.id === active.value?.id))
const state = computed(() => scenario.value?.id ?? 'new-progress')
const view = computed(() => scenario.value?.view ?? 'progress')
const variant = computed(() => scenario.value?.variant ?? 'blank')
const role = computed(() => scenario.value?.role ?? 'manager')
const contributor = computed(() => role.value === 'contributor')
const agreementPath = computed(() => portalPath(`/agreements/${agreement.value?.id ?? ''}`))
const backToRevisions = computed(() => route.query.from === 'revisions')
const agreementSectionPath = computed(() => portalPath(agreementPath.value.path, {
  section: backToRevisions.value ? 'revisions' : 'communications',
  ...(typeof route.query.access === 'string' ? { preview: route.query.access } : {})
}))
watch(agreement, record => {
  if (!record) void router.replace(portalPath('/agreements'))
}, { immediate: true })

function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }
const linkedClaim = computed(() => Object.values(linkedClaims).find(claim => claim.id === readRouteId('claim', route.query.claim)))
const linkedPeriod = computed(() => linkedClaim.value && 'period' in linkedClaim.value ? linkedClaim.value.period : undefined)
const heading = computed(() => {
  const claim = linkedClaim.value
  return claim && 'period' in claim ? formatClaimTitle(claim, locale.value) : claimTitle[locale.value]
})
const recordId = computed(() => linkedClaim.value?.id ?? '202')
useHead(() => ({ title: heading.value }))

const revised = computed(() => ['revise-claim', 'supporting-information', 'delivery-questions', 'review-revision', 'edit-expense-one', 'edit-expense-two', 'expense-two-saved'].includes(state.value))
const revisionEdit = computed(() => ['edit-expense-one', 'edit-expense-two'].includes(state.value))
const reviewing = computed(() => state.value === 'reviewing')
const resubmitted = computed(() => state.value.startsWith('resubmitted'))
const versionView = computed(() => revised.value || ['returned', 'accepted', 'compare', 'reviewing'].includes(state.value))
const withdrawal = computed(() => view.value === 'withdraw')
const receipt = computed(() => view.value === 'receipt' || withdrawal.value)
const oldReceipt = computed(() => ['submission-received', 'withdraw-confirmation-received'].includes(state.value))
const progressOnly = computed(() => ['viewer-progress', 'resubmitted'].includes(state.value))
const expensesOnly = computed(() => ['viewer-expenses', 'resubmitted-items'].includes(state.value))
const questionsOnly = computed(() => state.value === 'resubmitted-questions')
const corrections = computed(() => ['expense-corrections', 'expense-three'].includes(state.value))
const finalDelivery = computed(() => state.value === 'final-delivery')
const requestOpen = computed(() => [
  'respond', 'manager-saved', 'contributor-response', 'contributor-saved', 'response-correction', 'submitted-thread'
].includes(state.value))

const status = computed(() => {
  if (['accepted', 'compare'].includes(state.value)) return { text: t('Accepted', 'Acceptée'), tone: 'success' }
  if (state.value === 'withdrawn') return { text: t('Withdrawn', 'Retirée'), tone: 'withdrawn' }
  if (view.value === 'returned') return { text: t('Returned', 'Retournée'), tone: 'warning' }
  if (requestOpen.value) return { text: t('Information requested', 'Renseignements demandés'), tone: 'warning' }
  if (receipt.value || resubmitted.value) return { text: t('Submitted', 'Soumise'), tone: 'info' }
  if (reviewing.value) return { text: t('Reviewing', 'En cours d’examen'), tone: 'info' }
  if (['answers', 'request'].includes(view.value)) return { text: t('Under review', 'En cours d’examen'), tone: 'info' }
  if (revised.value) return { text: t('Revision in progress', 'Révision en cours'), tone: 'draft' }
  return { text: t('Draft', 'Brouillon'), tone: 'draft' }
})
const roleLabel = computed(() => ({
  manager: t('Manager', 'Gestionnaire'),
  contributor: t('Contributor', 'Contributeur'),
  viewer: t('Viewer', 'Lecture seule')
})[role.value])

const progress = ref('')
const progressEditing = ref(true)
const response = ref('')
const sentReplies = ref<string[]>([])
const saved = ref(false)
const delivery = ref('')
const support = ref('')
const hours = ref('')
const quantity = ref('')
const deliveryMethod = ref('')
const deliveryContact = ref('')
const deliveryEmail = ref('')
const lecternQuantity = ref('')
const earlier = ref('return')
const later = ref('accepted')
const withdrawDialog = useTemplateRef('withdrawDialog')
const expenseEditor = useTemplateRef('expenseEditor')
const expenseDraft = shallowRef<ClaimExpenseDraft>()
const expenseBeforeEdit = shallowRef<ClaimExpenseDraft>()

const screen = useTemplateRef('screen')
const withdrawAction = useTemplateRef('withdrawAction')
let inJourney = false

watch([state, () => readRouteId('agreement', route.params.id), linkedClaim], ([id]) => {
  if (!inJourney) {
    expenseDraft.value = undefined
    expenseBeforeEdit.value = undefined
    progress.value = variant.value === 'blank' ? '' : claimProgress[locale.value]
    const hasSentReply = ['response-sent', 'request-history', 'consecutive-requests'].includes(id)
    sentReplies.value = hasSentReply ? [claimResponse[locale.value]] : []
    response.value = hasSentReply || id === 'response-correction' ? '' : claimResponse[locale.value]
    support.value = t('The corrected invoice lists freight and installation separately.', 'La facture corrigée indique séparément le transport et l’installation.')
    hours.value = ''
    quantity.value = '7'
    deliveryMethod.value = 'pickup'
    deliveryContact.value = 'Morgan Lee'
    deliveryEmail.value = 'morgan@example.com'
    lecternQuantity.value = '1'
    earlier.value = 'return'
    later.value = 'accepted'
  }
  progressEditing.value = !['contributor-progress', 'before-corrections', 'final-delivery'].includes(id)
  delivery.value = t('All planned workshops have been delivered. Final participant materials and facilitator costs are included below.', 'Tous les ateliers prévus ont été offerts. Le matériel et les coûts d’animation finaux figurent ci-dessous.')
  saved.value = false
}, { immediate: true })

watch([withdrawal, withdrawDialog], ([open, element]) => {
  if (!element) return
  if (open && !element.open) element.showModal()
  else if (!open && element.open) element.close()
}, { flush: 'post' })

async function go(next: string, captureDraft = true) {
  if (captureDraft && view.value === 'expenses' && expenseEditor.value) expenseDraft.value = expenseEditor.value.snapshot()
  inJourney = true
  try { await select(next) } finally { inJourney = false }
  await nextTick()
  if (withdrawal.value || next === 'response-correction') return
  screen.value?.focus()
}
function reviseExpense(id: number) {
  expenseBeforeEdit.value = expenseEditor.value?.snapshot()
  void go(id === 1 ? 'edit-expense-one' : 'edit-expense-two')
}
function saveExpense() {
  void go(state.value === 'edit-expense-two' ? 'expense-two-saved' : 'revise-claim')
}
function cancelExpense() {
  expenseDraft.value = expenseBeforeEdit.value
  void go('revise-claim', false)
}
function save() { saved.value = true }
async function cancelWithdrawal() {
  await go(oldReceipt.value ? 'submission-received' : 'receipt')
  withdrawAction.value?.focus()
}
function nextEditor() {
  if (variant.value === 'blank') {
    void go(contributor.value ? 'contributor-new-expenses' : 'new-expenses')
    return
  }
  void go(finalDelivery.value ? 'final-register' : state.value === 'before-corrections' ? 'expense-corrections' : contributor.value ? 'grouped-budgets' : 'expenses')
}
function focusExpense(event: Event, expense: string) {
  event.preventDefault()
  if (state.value === expense) {
    document.getElementById('claim-expense-editor')?.focus()
  } else {
    void go(expense).then(() => document.getElementById('claim-expense-editor')?.focus())
  }
}
const capturedQuestions = computed(() => [
  { label: t('Required supporting details', 'Renseignements justificatifs obligatoires'), answer: view.value === 'returned' ? t('Please separate freight from installation on the invoice.', 'Veuillez séparer le transport de l’installation sur la facture.') : support.value },
  { label: t('Volunteer hours', 'Heures de bénévolat'), answer: reviewing.value ? '18' : view.value === 'returned' ? '16' : hours.value || t('No answer', 'Aucune réponse') },
  { label: t('Delivery method', 'Mode de livraison'), answer: reviewing.value || view.value === 'returned' || deliveryMethod.value === 'supplier' ? t('Supplier delivery', 'Livraison par le fournisseur') : t('Local pickup', 'Collecte locale') }
])
const comparisonColumns = computed(() => [
  { field: 'label', header: t('Changed field', 'Champ modifié'), rowHeader: true },
  { field: 'before', header: earlier.value === 'return' ? t('Before · Return snapshot 1', 'Avant · Instantané du retour 1') : t('Before · Version 1', 'Avant · Version 1') },
  { field: 'after', header: later.value === 'accepted' ? t('After · Version 3', 'Après · Version 3') : t('After · Version 2', 'Après · Version 2') }
])
const comparisonRows = computed(() => [
  { label: t('Amount (CAD)', 'Montant (CAD)'), before: earlier.value === 'return' ? '$325.00' : '$350.00', after: '$300.00' },
  { label: t('Description', 'Description'), before: t('Accessible handouts', 'Documents accessibles'), after: t('Large-print handouts for the community workshop', 'Documents en gros caractères pour l’atelier communautaire') },
  { label: t('Supporting receipt', 'Reçu justificatif'), before: t('None attached', 'Aucun fichier joint'), after: 'handouts-receipt.pdf' }
])
const comparisonQuestions = computed(() => [
  { label: capturedQuestions.value[0]?.label, before: t('Please separate freight from installation on the invoice.', 'Veuillez séparer le transport de l’installation sur la facture.'), after: capturedQuestions.value[0]?.answer, change: t('Changed', 'Modifié') },
  { label: capturedQuestions.value[1]?.label, before: earlier.value === 'return' ? '16' : '18', after: capturedQuestions.value[1]?.answer, change: t('Removed', 'Retiré') },
  { label: capturedQuestions.value[2]?.label, before: t('Supplier delivery', 'Livraison par le fournisseur'), after: capturedQuestions.value[2]?.answer, change: t('Changed', 'Modifié') }
])
const history = computed(() => {
  const entries = [
    { date: '2026-11-01', action: t('Version 1 submitted', 'Version 1 soumise') }
  ]
  if (reviewing.value) entries.unshift({ date: '2026-11-17', action: t('Version 1 under review', 'Version 1 en cours d’examen') })
  if ((versionView.value && !reviewing.value) || resubmitted.value) entries.unshift({ date: '2026-11-18', action: t('Returned for changes', 'Retournée pour modification') })
  if (resubmitted.value || ['accepted', 'compare'].includes(state.value)) entries.unshift({ date: '2026-11-19', action: t('Version 2 resubmitted', 'Version 2 soumise de nouveau') })
  if (['accepted', 'compare'].includes(state.value)) entries.unshift({ date: '2026-11-22', action: t('Version 3 accepted', 'Version 3 acceptée') })
  if (state.value === 'withdrawn') entries.unshift({ date: '2026-11-18', action: t('Submission withdrawn (simulated)', 'Soumission retirée (simulation)') })
  return entries
})
</script>

<template>
  <article v-if="agreement" class="portal-submission claim-page">
    <DemoPageHeading :title="heading" />
    <div class="claim-identity">
      <p><NuxtLink :to="agreementPath">{{ agreement.title[locale] }}</NuxtLink> <span>{{ agreement.reference }}</span></p>
      <p>{{ t('Project delivery', 'Livraison du projet') }} · {{ roleLabel }}</p>
      <p v-if="versionView">{{ t('Record ID', 'Identifiant du dossier') }}: {{ displayRecordId('claim', recordId) }}</p>
      <div class="claim-status-line">
        <span class="claim-status" :class="status.tone">{{ status.text }}</span>
        <strong v-if="versionView">{{ revised ? t('Version 2 draft', 'Brouillon de la version 2') : state === 'returned' ? t('Return snapshot 1', 'Instantané du retour 1') : reviewing ? t('Version 1', 'Version 1') : t('Version 3', 'Version 3') }}</strong>
      </div>
    </div>

    <div ref="screen" tabindex="-1" class="claim-content">
      <template v-if="view === 'progress' || view === 'expenses' || progressOnly || expensesOnly || questionsOnly">
        <p v-if="!revised" class="claim-form-name">{{ t('Progress and expenditures', 'Progrès et dépenses') }}</p>
        <p class="claim-step">{{ t('Step', 'Étape') }} {{ revised || expensesOnly || view === 'expenses' ? 2 : questionsOnly ? 3 : 1 }} {{ t('of', 'sur') }} {{ revised ? 4 : resubmitted ? 3 : 2 }}</p>
        <h2>{{ questionsOnly ? t('Additional questions', 'Questions supplémentaires') : expensesOnly || view === 'expenses' ? t('Claim', 'Demande de remboursement') : finalDelivery ? t('Project delivery', 'Livraison du projet') : t('Progress', 'Progrès') }}</h2>
      </template>

      <form v-if="view === 'progress'" novalidate class="claim-section" @submit.prevent.stop="nextEditor">
        <template v-if="progressEditing">
          <gcds-textarea class="claim-wide-field" :lang="locale" name="progress" textarea-id="claim-progress" :label="t('Describe progress this period', 'Décrivez les progrès réalisés pendant cette période')" :rows="5" :maxlength="2000" required validate-on="other" :value.prop="progress" @gcdsInput="progress = $event.detail" />
        </template>
        <template v-else>
          <h3>{{ t('Progress this period', 'Progrès pendant cette période') }}</h3>
          <p class="claim-prose">{{ t('Describe progress this period', 'Décrivez les progrès réalisés pendant cette période') }}<br>{{ progress }}</p>
          <PortalTextAction @activate="progressEditing = true">{{ t('Edit progress answer', 'Modifier la réponse sur les progrès') }}</PortalTextAction>
        </template>
        <section v-if="finalDelivery" class="claim-section">
          <h3>{{ t('Final delivery', 'Livraison finale') }}</h3>
          <gcds-select class="claim-select-field" :lang="locale" select-id="delivery-finished" name="delivery-finished" :label="t('Has project delivery finished?', 'Le projet est-il terminé?')" value="yes" required validate-on="other">
            <option value="yes">{{ t('Yes', 'Oui') }}</option><option value="no">{{ t('No', 'Non') }}</option>
          </gcds-select>
          <gcds-textarea class="claim-wide-field" :lang="locale" textarea-id="delivery-completed" name="delivery-completed" :label="t('Describe the completed work', 'Décrivez les travaux terminés')" :rows="6" required validate-on="other" :value.prop="delivery" @gcdsInput="delivery = $event.detail" />
        </section>
        <p v-if="!contributor" class="claim-small">{{ t('Demo: saves are simulated. You can save incomplete answers.', 'Démo : les enregistrements sont simulés. Vous pouvez enregistrer des réponses incomplètes.') }}</p>
        <div class="claim-actions">
          <gcds-button size="small" button-role="secondary" @gcdsClick="save">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
          <PortalTextAction v-if="!contributor" @activate="nextEditor">{{ t('Continue', 'Continuer') }}</PortalTextAction>
          <gcds-button v-else type="submit" size="small" button-role="secondary">{{ t('Save and continue', 'Enregistrer et continuer') }}</gcds-button>
        </div>
        <p v-if="contributor" class="claim-small">{{ t('A Manager can submit this report.', 'Un gestionnaire peut soumettre ce rapport.') }}</p>
      </form>

      <form v-else-if="view === 'expenses'" novalidate class="claim-section" @submit.prevent.stop="revisionEdit ? saveExpense() : go(revised ? 'delivery-questions' : contributor ? 'contributor-review' : 'review')">
        <div v-if="corrections" class="claim-errors" role="alert">
          <h3>{{ t('There are 2 problems to correct', 'Il y a 2 problèmes à corriger') }}</h3>
          <ol>
            <li><a href="#claim-expense-editor" @click="focusExpense($event, 'expense-corrections')">{{ t('Eligible expenditures, Expense 2 — enter a description.', 'Dépenses admissibles, dépense 2 — entrez une description.') }}</a></li>
            <li><a href="#claim-expense-editor" @click="focusExpense($event, 'expense-three')">{{ t('Eligible expenditures, Expense 3 — enter a valid amount.', 'Dépenses admissibles, dépense 3 — entrez un montant valide.') }}</a></li>
          </ol>
        </div>
        <PortalTextAction v-if="revisionEdit" @activate="cancelExpense">{{ t('Back to claim items', 'Retour aux postes de la demande') }}</PortalTextAction>
        <template v-else-if="revised">
          <gcds-notice :lang="locale" notice-role="warning" notice-title-tag="h3" :notice-title="t('Changes requested', 'Modifications demandées')">
            <gcds-text margin-bottom="0">{{ t('Attach the missing receipt and confirm the updated amount for accessible handouts.', 'Joignez le reçu manquant et confirmez le montant des documents accessibles.') }}</gcds-text>
          </gcds-notice>
          <p class="claim-prose">{{ t('Choose Edit beside an expense to review its changes and update the item. Continue when the claim items are ready.', 'Sélectionnez Modifier à côté d’une dépense pour vérifier ses changements. Continuez lorsque les postes sont prêts.') }}</p>
        </template>
        <PortalClaimExpenses :budget="agreement.value" :paid="agreement.paid" ref="expenseEditor" :key="`${agreement.id}-${state}`" :variant="variant" :snapshot="expenseDraft" editable :revised="revised" :compact="revised" @revise="reviseExpense" />
        <div v-if="revisionEdit" class="claim-actions">
          <gcds-button type="submit" size="small">{{ t('Save expense', 'Enregistrer la dépense') }}</gcds-button>
          <gcds-button size="small" button-role="secondary" @gcdsClick="cancelExpense">{{ t('Cancel', 'Annuler') }}</gcds-button>
        </div>
        <template v-else-if="revised">
          <gcds-button type="submit" size="small">{{ t('Continue', 'Continuer') }}</gcds-button>
          <p class="claim-back"><PortalTextAction @activate="go('supporting-information')">{{ t('Back to supporting information', 'Retour aux renseignements à l’appui') }}</PortalTextAction></p>
        </template>
        <template v-else>
          <p class="claim-small">{{ t('Demo: saves and submissions use mock data.', 'Démo : les enregistrements et les soumissions utilisent des données fictives.') }}</p>
          <div class="claim-actions">
            <PortalTextAction @activate="go(contributor ? 'contributor-progress' : 'progress')">{{ t('Previous: progress', 'Précédent : progrès') }}</PortalTextAction>
            <gcds-button size="small" button-role="secondary" @gcdsClick="save">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
            <gcds-button type="submit" size="small" :disabled="variant === 'blank' && !expenseEditor?.ready">{{ t('Review report', 'Vérifier le rapport') }}</gcds-button>
          </div>
          <p v-if="contributor" class="claim-small">{{ t('A Manager can submit this report.', 'Un gestionnaire peut soumettre ce rapport.') }}</p>
        </template>
      </form>

      <PortalSubmissionConversation v-else-if="view === 'request'" v-model="response" v-model:sent-replies="sentReplies" :variant="variant" :contributor="contributor" @go="go" @sent="agreement.id === notificationAgreement && resolveNotification(recordId)" />

      <template v-else-if="reviewing">
        <h2>{{ t('Under review', 'En cours d’examen') }}</h2>
        <gcds-notice :lang="locale" notice-role="info" notice-title-tag="h3" :notice-title="t('Under review', 'En cours d’examen')">
          <gcds-text margin-bottom="0">{{ t('Morgan Lee started reviewing version 1 on Nov 17. You can view the submitted version while it is under review.', 'Morgan Lee a commencé à examiner la version 1 le 17 nov. Vous pouvez consulter la version soumise pendant l’examen.') }}</gcds-text>
        </gcds-notice>
        <dl class="claim-facts lined">
          <dt>{{ t('Claim total', 'Total de la demande') }}</dt><dd>CAD $1,600.00</dd>
          <dt>{{ t('Submitted by', 'Soumis par') }}</dt><dd>Alex Morgan · {{ t('Nov 15, 2026', '15 nov. 2026') }}</dd>
        </dl>
      </template>

      <template v-else-if="view === 'returned'">
        <h2>{{ t('Returned for changes', 'Retournée pour modification') }}</h2>
        <gcds-notice :lang="locale" notice-role="warning" notice-title-tag="h3" :notice-title="t('Changes requested', 'Modifications demandées')">
          <gcds-text margin-bottom="0">{{ t('Attach the missing receipt and confirm the updated amount for accessible handouts. Returned by Morgan Lee on Nov 18, 2026.', 'Joignez le reçu manquant et confirmez le montant des documents accessibles. Retournée par Morgan Lee le 18 nov. 2026.') }}</gcds-text>
        </gcds-notice>
        <dl class="claim-facts lined">
          <dt>{{ t('Claim total in version 1', 'Total de la version 1') }}</dt><dd>CAD $1,600.00</dd>
          <dt>{{ t('Claim total in the returned snapshot', 'Total de l’instantané retourné') }}</dt><dd>CAD $1,575.00</dd>
        </dl>
      </template>

      <template v-else-if="view === 'questions'">
        <p class="claim-step">{{ state === 'supporting-information' ? t('Step 1 of 4', 'Étape 1 sur 4') : t('Step 3 of 4', 'Étape 3 sur 4') }}</p>
        <h2>{{ state === 'supporting-information' ? t('Supporting information', 'Renseignements à l’appui') : t('Delivery', 'Livraison') }}</h2>
        <p class="claim-prose">{{ t('Review the answers in the returned snapshot, then update them before continuing.', 'Vérifiez les réponses de l’instantané retourné, puis mettez-les à jour avant de continuer.') }}</p>
        <form novalidate @submit.prevent.stop="go(state === 'supporting-information' ? 'revise-claim' : 'review-revision')">
          <template v-if="state === 'supporting-information'">
            <div class="claim-change"><strong>{{ t('Required supporting details · Updated during review', 'Renseignements justificatifs · Mis à jour pendant l’examen') }}</strong><p>{{ t('Reviewer’s suggestion', 'Suggestion de l’équipe de traitement') }}<br>{{ t('Please separate freight from installation on the invoice.', 'Veuillez séparer le transport de l’installation sur la facture.') }}</p><gcds-button size="small" button-role="secondary" @gcdsClick="support = t('Please separate freight from installation on the invoice.', 'Veuillez séparer le transport de l’installation sur la facture.')">{{ t('Use suggestion', 'Utiliser la suggestion') }}</gcds-button></div>
            <gcds-textarea class="claim-wide-field" :lang="locale" textarea-id="supporting-details" name="supporting-details" :label="t('Required supporting details', 'Renseignements justificatifs obligatoires')" :rows="5" required validate-on="other" :value.prop="support" @gcdsInput="support = $event.detail" />
            <div class="claim-change"><strong>{{ t('Volunteer hours · Updated during review', 'Heures de bénévolat · Mises à jour pendant l’examen') }}</strong><p>{{ t('Reviewer’s suggestion', 'Suggestion de l’équipe de traitement') }}: 16</p><gcds-button size="small" button-role="secondary" @gcdsClick="hours = '16'">{{ t('Use suggestion', 'Utiliser la suggestion') }}</gcds-button></div>
            <gcds-input class="claim-wide-field" :lang="locale" input-id="volunteer-hours" name="volunteer-hours" :label="t('Volunteer hours', 'Heures de bénévolat')" :hint="t('Enter a whole number from 0 to 200, if applicable.', 'Entrez un nombre entier de 0 à 200, s’il y a lieu.')" validate-on="other" :value="hours" @gcdsInput="hours = $event.detail" />
          </template>
          <template v-else>
            <gcds-select class="claim-select-field" :lang="locale" select-id="delivery-method" name="delivery-method" :label="t('Delivery method', 'Mode de livraison')" :hint="t('Choose a delivery method.', 'Choisissez un mode de livraison.')" validate-on="other" :value="deliveryMethod" @gcdsChange="deliveryMethod = $event.detail">
              <option value="pickup">{{ t('Local pickup', 'Collecte locale') }}</option><option value="supplier">{{ t('Supplier delivery', 'Livraison par le fournisseur') }}</option>
            </gcds-select>
            <h3>{{ t('Items delivered', 'Articles livrés') }}</h3>
            <div class="claim-change"><strong>{{ t('Folding tables · Quantity changed', 'Tables pliantes · Quantité modifiée') }}</strong><p>{{ t('Reviewer’s suggested quantity', 'Quantité suggérée') }}: 6</p><gcds-button size="small" button-role="secondary" @gcdsClick="quantity = '6'">{{ t('Use suggestion', 'Utiliser la suggestion') }}</gcds-button>
              <gcds-input class="claim-select-field" :lang="locale" input-id="revised-quantity" name="revised-quantity" :label="t('Your revised quantity', 'Votre quantité révisée')" required validate-on="other" :value="quantity" @gcdsInput="quantity = $event.detail" />
            </div>
            <h3>{{ t('Delivery contacts', 'Personnes-ressources pour la livraison') }}</h3>
            <div class="claim-columns">
              <gcds-input :lang="locale" input-id="delivery-contact" name="delivery-contact" :label="t('Contact name', 'Nom de la personne-ressource')" :value="deliveryContact" required validate-on="other" @gcdsInput="deliveryContact = $event.detail" />
              <gcds-input :lang="locale" input-id="delivery-email" name="delivery-email" type="email" :label="t('Email address', 'Adresse courriel')" :value="deliveryEmail" required validate-on="other" @gcdsInput="deliveryEmail = $event.detail" />
            </div>
            <gcds-input class="claim-select-field" :lang="locale" input-id="lectern-quantity" name="lectern-quantity" :label="t('Portable lectern quantity', 'Quantité de lutrins portatifs')" :value="lecternQuantity" required validate-on="other" @gcdsInput="lecternQuantity = $event.detail" />
          </template>
          <gcds-button type="submit" size="small">{{ state === 'supporting-information' ? t('Continue', 'Continuer') : t('Review revision', 'Vérifier la révision') }}</gcds-button>
        </form>
      </template>

      <template v-else-if="view === 'compare'">
        <h2>{{ t('Compare versions', 'Comparer les versions') }}</h2>
        <p class="claim-prose">{{ t('Compare two saved snapshots. Changes are grouped by line item and additional questions.', 'Comparez deux instantanés enregistrés. Les modifications sont regroupées par poste et par question supplémentaire.') }}</p>
        <form novalidate class="claim-columns" @submit.prevent>
          <gcds-select :lang="locale" select-id="earlier-version" name="earlier-version" :label="t('Earlier snapshot', 'Instantané antérieur')" validate-on="other" :value="earlier" @gcdsChange="earlier = $event.detail">
            <option value="return">{{ t('Return snapshot 1 · Nov 18', 'Instantané du retour 1 · 18 nov.') }}</option><option value="original">{{ t('Version 1 · Nov 1', 'Version 1 · 1er nov.') }}</option>
          </gcds-select>
          <gcds-select :lang="locale" select-id="later-version" name="later-version" :label="t('Later snapshot', 'Instantané ultérieur')" validate-on="other" :value="later" @gcdsChange="later = $event.detail">
            <option value="accepted">{{ t('Version 3 · Nov 22', 'Version 3 · 22 nov.') }}</option><option value="revised">{{ t('Version 2 · Nov 19', 'Version 2 · 19 nov.') }}</option>
          </gcds-select>
        </form>
        <h3>{{ t('Line-item changes', 'Modifications des postes') }}</h3>
        <p class="claim-small">{{ t('1 changed line item · 3 changed fields', '1 poste modifié · 3 champs modifiés') }}</p>
        <div class="claim-change">
          <strong>{{ t('Expense 2 · Accessible handouts', 'Dépense 2 · Documents accessibles') }}</strong>
          <p>{{ t('Program delivery / Materials and supplies', 'Prestation du programme / Matériel et fournitures') }}</p>
          <gcds-table filter :lang="locale" :columns.prop="comparisonColumns" :data.prop="comparisonRows" />
        </div>
        <p class="claim-small">{{ t('Document total (CAD)', 'Total du document (CAD)') }}: {{ earlier === 'return' ? '$1,575.00' : '$1,600.00' }} → $1,550.00</p>
        <h3>{{ t('Additional question changes', 'Modifications aux questions supplémentaires') }}</h3>
        <div v-for="question in comparisonQuestions" :key="question.label" class="claim-change">
          <div class="claim-change-heading"><strong>{{ question.label }}</strong><span>{{ question.change }}</span></div>
          <div class="claim-columns">
            <p class="claim-small">{{ comparisonColumns[1]?.header }}<br>{{ question.before }}</p>
            <p class="claim-small">{{ comparisonColumns[2]?.header }}<br>{{ question.after }}</p>
          </div>
        </div>
        <h3>{{ t('Structured answer changes', 'Modifications aux réponses structurées') }}</h3>
        <div v-for="change in [t('Folding tables: quantity 6 → 7', 'Tables pliantes : quantité 6 → 7'), t('Camille Roy · Removed', 'Camille Roy · Retirée'), t('Portable lectern · Added', 'Lutrin portatif · Ajouté')]" :key="change" class="claim-change">{{ change }}</div>
        <p class="claim-small">{{ later === 'accepted' ? t('Compared with accepted version 3.', 'Comparaison avec la version 3 acceptée.') : t('Compared with resubmitted version 2.', 'Comparaison avec la version 2 soumise de nouveau.') }}</p>
      </template>

      <template v-else-if="state === 'accepted'">
        <h2>{{ t('Submission accepted', 'Soumission acceptée') }}</h2>
        <gcds-notice :lang="locale" notice-role="success" notice-title-tag="h3" :notice-title="t('Version 3 accepted', 'Version 3 acceptée')">
          <gcds-text margin-bottom="0">{{ t('Morgan Lee accepted version 3 on Nov 22, 2026. A draft claim was created for further processing.', 'Morgan Lee a accepté la version 3 le 22 nov. 2026. Un brouillon a été créé pour la suite du traitement.') }}</gcds-text>
        </gcds-notice>
        <dl class="claim-facts lined">
          <dt>{{ t('Claim total', 'Total de la demande') }}</dt><dd>CAD $1,550.00</dd>
          <dt>{{ t('Accepted document', 'Document accepté') }}</dt><dd>{{ t('Version 3 · Nov 22, 2026', 'Version 3 · 22 nov. 2026') }}</dd>
        </dl>
        <gcds-button size="small" @gcdsClick="go('compare')">{{ t('Compare versions', 'Comparer les versions') }}</gcds-button>
      </template>

      <template v-else>
        <template v-if="view === 'review'">
          <p v-if="revised" class="claim-step">{{ t('Step 4 of 4', 'Étape 4 sur 4') }}</p>
          <h2>{{ revised ? t('Review', 'Vérification') : t('Review and submit', 'Vérifier et soumettre') }}</h2>
          <p>{{ t('Review each form and the supporting details.', 'Vérifiez chaque formulaire et les renseignements justificatifs.') }}</p>
          <h3 v-if="!revised">{{ t('Forms to review', 'Formulaires à vérifier') }}</h3>
        </template>
        <template v-if="receipt">
          <gcds-notice v-if="state !== 'withdraw-confirmation-received'" :lang="locale" notice-role="success" notice-title-tag="h2" :notice-title="t('Submission received (simulated)', 'Soumission reçue (simulation)')">
            <gcds-text margin-bottom="0">{{ state === 'receipt' ? t('Nothing was sent to a government service.', 'Rien n’a été transmis à un service gouvernemental.') : t('A copy of your forms, answers and file details is shown in this demo. Nothing was sent to a government service.', 'Une copie de vos formulaires, réponses et détails de fichiers est affichée dans cette démo. Rien n’a été transmis à un service gouvernemental.') }}</gcds-text>
          </gcds-notice>
          <template v-if="state !== 'receipt'">
            <h2>{{ t('Your receipt', 'Votre reçu') }}</h2>
            <p class="claim-prose">{{ t('Record ID', 'Identifiant du dossier') }}: {{ displayRecordId('claim', recordId) }}<br>{{ oldReceipt ? t('Submitted snapshot: November 1, 2026, 10:00 UTC.', 'Instantané soumis : 1er novembre 2026, 10 h UTC.') : t('Submitted snapshot: November 18, 2026, 10:00 UTC (simulated demonstration event).', 'Instantané soumis : 18 novembre 2026, 10 h UTC (événement de démonstration simulé).') }}</p>
          </template>
        </template>
        <gcds-notice v-if="state === 'withdrawn' || progressOnly || expensesOnly || questionsOnly" :lang="locale" notice-role="info" notice-title-tag="h3" :notice-title="state === 'withdrawn' ? t('Submission withdrawn', 'Soumission retirée') : t('Submitted answers', 'Réponses soumises')">
          <gcds-text margin-bottom="0">{{ state === 'withdrawn' ? t('The original answers, attachment metadata and status history are retained in this preview.', 'Les réponses originales, les métadonnées des pièces jointes et l’historique sont conservés dans cet aperçu.') : resubmitted ? t('These answers were captured when the report was submitted on November 19, 2026.', 'Ces réponses ont été enregistrées lors de la soumission du rapport le 19 novembre 2026.') : t('These answers and supporting document details were captured when the report was submitted on November 1, 2026.', 'Ces réponses et les détails des documents ont été enregistrés lors de la soumission du rapport le 1er novembre 2026.') }}</gcds-text>
        </gcds-notice>
        <PortalTextAction v-if="state === 'submitted-thread'" @activate="go('respond')">{{ t('Message thread · 1 reply requested', 'Conversation · 1 réponse demandée') }}</PortalTextAction>
        <template v-if="state !== 'receipt'">
          <template v-if="!progressOnly && !expensesOnly && !questionsOnly && view !== 'review'">
            <h2>{{ t('Original submitted answers', 'Réponses soumises initialement') }}</h2>
            <p>{{ t('This is the saved copy of your submission.', 'Il s’agit de la copie enregistrée de votre soumission.') }}</p>
          </template>
          <section v-if="!revised && !expensesOnly && !questionsOnly" class="claim-section">
            <h3>{{ progressOnly ? t('Progress this period', 'Progrès pendant cette période') : t('Progress and expenditures', 'Progrès et dépenses') }}</h3>
            <PortalTextAction v-if="view === 'review'" @activate="go(contributor ? 'contributor-progress' : 'progress')">{{ t('Edit Progress and expenditures', 'Modifier les progrès et les dépenses') }}</PortalTextAction>
            <p class="claim-prose"><strong>{{ t('Describe progress this period', 'Décrivez les progrès réalisés pendant cette période') }}</strong><br>{{ progress || t('No answer', 'Aucune réponse') }}</p>
            <PortalTextAction v-if="view === 'review'" @activate="go(contributor ? 'grouped-budgets' : 'expenses')">{{ t('Edit Claim', 'Modifier la demande') }}</PortalTextAction>
          </section>
          <PortalClaimExpenses v-if="!progressOnly && !questionsOnly" :key="`${agreement.id}-${state}`" :budget="agreement.value" :paid="agreement.paid" :variant="variant" :snapshot="expenseDraft" :period="linkedPeriod" :compact="revised || state === 'resubmitted-items'" :revised="revised || resubmitted" />
        </template>
      </template>

      <section v-if="questionsOnly || reviewing || view === 'returned' || state === 'review-revision'" class="claim-section">
        <h3 v-if="!questionsOnly">{{ t('Additional questions', 'Questions supplémentaires') }}</h3>
        <dl class="claim-facts">
          <template v-for="question in capturedQuestions" :key="question.label"><dt>{{ question.label }}</dt><dd>{{ question.answer }}</dd></template>
        </dl>
        <p><strong>{{ t('Items delivered', 'Articles livrés') }}</strong><br>{{ t('Folding tables', 'Tables pliantes') }} · {{ reviewing ? 8 : view === 'returned' ? 6 : quantity }}<br>{{ t('Stacking chairs', 'Chaises empilables') }} · 24<br><template v-if="!reviewing && view !== 'returned'">{{ t('Portable lectern', 'Lutrin portatif') }} · {{ lecternQuantity }}</template></p>
        <p><strong>{{ t('Delivery contacts', 'Personnes-ressources pour la livraison') }}</strong><br>{{ deliveryContact }} · {{ deliveryEmail }}<template v-if="reviewing || view === 'returned'">; Camille Roy · camille@example.com</template></p>
      </section>

      <div v-if="view === 'review'" class="claim-actions">
        <PortalTextAction @activate="go(revised ? 'delivery-questions' : contributor ? 'grouped-budgets' : 'expenses')">{{ t('Previous', 'Précédent') }}</PortalTextAction>
        <gcds-button v-if="!revised" size="small" button-role="secondary" @gcdsClick="save">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
        <gcds-button v-if="!contributor" size="small" @gcdsClick="go(revised ? 'resubmitted' : 'receipt')">{{ revised ? t('Submit revision (simulated)', 'Soumettre la révision (simulation)') : t('Submit (simulated)', 'Soumettre (simulation)') }}</gcds-button>
      </div>
      <PortalTextAction v-if="reviewing" @activate="go('viewer-progress')">{{ t('View submitted version 1', 'Voir la version 1 soumise') }}</PortalTextAction>
      <div v-if="view === 'returned'" class="claim-actions">
        <gcds-button size="small" @gcdsClick="go('supporting-information')">{{ t('Review changes and revise', 'Vérifier les modifications et réviser') }}</gcds-button>
        <PortalTextAction @activate="go('viewer-progress')">{{ t('View submitted version 1', 'Voir la version 1 soumise') }}</PortalTextAction>
      </div>
      <div v-if="progressOnly || expensesOnly || questionsOnly" class="claim-actions">
        <PortalTextAction v-if="progressOnly" @activate="go(resubmitted ? 'resubmitted-items' : 'viewer-expenses')">{{ t('Next: claim', 'Suivant : demande') }}</PortalTextAction>
        <PortalTextAction v-if="expensesOnly" @activate="go(resubmitted ? 'resubmitted' : 'viewer-progress')">{{ t('Previous: progress', 'Précédent : progrès') }}</PortalTextAction>
        <PortalTextAction v-if="state === 'resubmitted-items'" @activate="go('resubmitted-questions')">{{ t('Next: additional questions', 'Suivant : questions supplémentaires') }}</PortalTextAction>
        <PortalTextAction v-if="questionsOnly" @activate="go('resubmitted-items')">{{ t('Previous: claim', 'Précédent : demande') }}</PortalTextAction>
      </div>

      <gcds-details v-if="receipt || view === 'returned' || view === 'compare' || (view === 'answers' && !progressOnly && !expensesOnly)" class="claim-history" :lang="locale" :details-title="t('Status history', 'Historique des états')">
        <ol class="claim-timeline">
          <li v-for="entry in history" :key="entry.date"><strong>{{ entry.action }}</strong><br><time :datetime="entry.date">{{ entry.date }}</time></li>
        </ol>
      </gcds-details>

      <p v-if="saved" role="status" class="claim-save">{{ t('Draft saved (simulated).', 'Brouillon enregistré (simulation).') }}</p>
      <div v-if="receipt && !withdrawal" class="claim-actions">
        <gcds-button ref="withdrawAction" size="small" button-role="danger" @gcdsClick="go(oldReceipt ? 'withdraw-confirmation-received' : 'withdraw-confirmation')">{{ t('Withdraw submission', 'Retirer la soumission') }}</gcds-button>
      </div>
      <p v-if="backToRevisions || route.query.from === 'communications'" class="claim-back"><NuxtLink :to="agreementSectionPath">{{ backToRevisions ? t('Back to Revisions', 'Retour aux révisions') : t('Back to Communications', 'Retour aux communications') }}</NuxtLink></p>
      <div v-else-if="view === 'request' || view === 'compare' || view === 'questions'" class="claim-back">
        <PortalTextAction @activate="go(view === 'request' ? role === 'viewer' ? 'viewer-progress' : contributor ? 'contributor-progress' : 'submitted-thread' : view === 'compare' ? 'accepted' : state === 'supporting-information' ? 'returned' : 'revise-claim')">{{ view === 'compare' ? t('Back to accepted submission', 'Retour à la soumission acceptée') : t('Back to claim', 'Retour à la demande') }}</PortalTextAction>
      </div>
      <p v-else-if="!['progress', 'expenses'].includes(view) && !progressOnly" class="claim-back"><NuxtLink :to="agreementPath">{{ t('Back to agreement', 'Retour à l’entente') }}</NuxtLink></p>
    </div>

    <dialog ref="withdrawDialog" aria-labelledby="withdraw-heading" @cancel.prevent="cancelWithdrawal">
      <h2 id="withdraw-heading">{{ oldReceipt ? t('Withdraw this submission?', 'Retirer cette soumission?') : t('Withdraw submission?', 'Retirer la soumission?') }}</h2>
      <p><strong>{{ heading }} · {{ displayRecordId('claim', recordId) }}</strong></p>
      <p>{{ t('The original submitted forms, answers and file details will be retained. This change is simulated only.', 'Les formulaires, réponses et détails de fichiers soumis seront conservés. Cette modification est simulée.') }}</p>
      <p>{{ t('The status will become Withdrawn.', 'L’état passera à Retirée.') }}</p>
      <div class="claim-actions">
        <gcds-button size="small" button-role="secondary" autofocus @gcdsClick="cancelWithdrawal">{{ t('Cancel', 'Annuler') }}</gcds-button>
        <gcds-button size="small" button-role="danger" @gcdsClick="go('withdrawn')">{{ t('Withdraw submission', 'Retirer la soumission') }}</gcds-button>
      </div>
    </dialog>
  </article>
</template>

<style src="~/assets/css/submission.css"></style>

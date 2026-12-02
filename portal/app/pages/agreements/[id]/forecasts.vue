<script setup lang="ts">
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { agreements } from '~/fixtures/agreements'
import { notificationAgreement } from '~/fixtures/notifications'
import { forecastLines, forecastPreview, forecastRecords, forecastTitle, formatForecastTitle } from '~/preview/forecast'

definePageMeta({
  designPreview: { options: forecastPreview },
  middleware: to => {
    if (to.query.preview === 'recover-draft' || to.query.preview === 'recovered-forecast') {
      return navigateTo({ path: to.path, query: { ...to.query, preview: 'resume-draft' }, hash: to.hash }, { replace: true })
    }
  }
})

const route = useRoute()
const { locale, portalPath } = usePortalLocale()
const { resolve: resolveNotification } = usePortalNotifications()
const { active, select } = usePortalPreview()
const record = computed(() => agreements.find(record => record.id === readRouteId('agreement', route.params.id)))
watch(record, value => {
  if (!value) void navigateTo(portalPath('/agreements'), { replace: true })
}, { immediate: true })

const scenario = computed(() => forecastPreview.find(item => item.id === active.value?.id) ?? forecastPreview[0])
const state = computed(() => scenario.value?.id ?? 'forecast')
const view = computed(() => scenario.value?.view ?? 'amounts')
const contributor = computed(() => scenario.value?.contributor ?? false)
const revised = computed(() => ['volunteer-planning', 'revise', 'edit-travel', 'travel-saved', 'delivery-questions', 'review-revision'].includes(state.value))
const resubmitted = computed(() => state.value.startsWith('resubmitted-'))
const receipt = computed(() => view.value === 'receipt' || view.value === 'withdraw')
const viewer = computed(() => state.value.startsWith('viewer-'))
const submittedProject = computed(() => ['submitted-project', 'viewer-project'].includes(state.value))
const showProject = computed(() => view.value === 'review' && !revised.value || state.value === 'withdrawn' || submittedProject.value)
const showAmounts = computed(() => view.value === 'review' || ['withdrawn', 'submitted-snapshot', 'viewer-snapshot', 'resubmitted-breakdown'].includes(state.value))
const agreementPath = computed(() => portalPath(`/agreements/${record.value?.id ?? ''}`))
const backToRevisions = computed(() => route.query.from === 'revisions')
const agreementSectionPath = computed(() => portalPath(agreementPath.value.path, {
  section: backToRevisions.value ? 'revisions' : 'communications',
  ...(typeof route.query.access === 'string' ? { preview: route.query.access } : {})
}))
const linkedForecast = computed(() => Object.values(forecastRecords).find(item => item.id === readRouteId('forecast', route.query.forecast)))
const title = computed(() => {
  const forecast = linkedForecast.value
  if (!forecast) return forecastTitle[locale.value]
  const version = state.value === 'accepted' || view.value === 'compare' ? 3 : revised.value || resubmitted.value ? 2 : forecast.version
  return formatForecastTitle({ ...forecast, version })
})
useHead(() => ({ title: title.value }))
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }

const status = computed(() => {
  if (state.value === 'withdrawn') return { text: t('Withdrawn', 'Retirées'), tone: 'withdrawn' }
  if (state.value === 'accepted' || view.value === 'compare') return { text: t('Accepted', 'Acceptées'), tone: 'success' }
  if (state.value === 'returned') return { text: t('Returned', 'Retournées'), tone: 'warning' }
  if (state.value === 'reviewing' || state.value === 'response-sent') return { text: t('Under review', 'En cours d’examen'), tone: 'info' }
  if (view.value === 'messages') return { text: t('Information requested', 'Renseignements demandés'), tone: 'info' }
  if (receipt.value || view.value === 'submitted') return { text: t('Submitted', 'Soumises'), tone: 'info' }
  return { text: revised.value ? t('Revision in progress', 'Révision en cours') : t('Draft', 'Brouillon'), tone: 'draft' }
})

const heading = useTemplateRef('screen')
const dialog = useTemplateRef('withdrawDialog')
const uploader = useTemplateRef<{ files: FileList }>('uploader')
const withdrawAction = useTemplateRef('withdrawAction')
const amountForm = useTemplateRef('amountForm')
const amountEditor = useTemplateRef('amountEditor')
const attempted = ref(false)
const amounts = ref<Record<string, string[]>>({})
const attachment = ref('')
const fileVersion = ref(0)
const travel = ref('')
const travelBefore = shallowRef<{ amounts: Record<string, string[]>; travel: string }>()
const reply = ref('')
const sentReplies = ref<string[]>([])
const saved = ref(false)
const hours = ref('')
const quantity = ref('')
const contact = ref('')
const earlier = ref('returned')
const later = ref('revised')
const note = ref('')
const project = ref({
  name: '', goal: '', partners: 'yes', description: '', plans: '',
  contacts: [] as { id: number; name: string; email: string }[]
})
let followingJourney = false

watch([state, () => readRouteId('agreement', route.params.id), linkedForecast], ([id]) => {
  saved.value = false
  attempted.value = false
  if (followingJourney) return
  amounts.value = Object.fromEntries(forecastLines.map(line => [line.id, Array.from({ length: 12 }, () => String(line.monthly))]))
  if (id === 'amount-corrections' || id === 'before-review') {
    amounts.value.staff?.splice(7, 1, '')
    amounts.value.materials?.splice(8, 1, '')
  }
  if (revised.value || resubmitted.value) {
    amounts.value.travel?.splice(6, 3, '500', '500', id === 'revise' ? '600' : '300')
  }
  if (id === 'resume-draft') {
    amounts.value.staff = Array.from({ length: 12 }, () => '3000')
    amounts.value.materials = Array.from({ length: 12 }, () => '2000')
  }
  attachment.value = id === 'submitted-snapshot' ? '' : 'supporting-plan.pdf · PDF · 24 kB'
  fileVersion.value++
  travelBefore.value = undefined
  earlier.value = 'returned'
  later.value = 'revised'
  const exampleReply = t('Three visits at $300.00 each account for the $900.00 estimate.', 'Trois visites à 300,00 $ chacune représentent l’estimation de 900,00 $.')
  sentReplies.value = ['response-sent', 'viewer-messages'].includes(id) ? [exampleReply] : []
  reply.value = ['response-sent', 'viewer-messages', 'response-correction'].includes(id) ? '' : exampleReply
  travel.value = t('Fewer site visits are planned this month.', 'Moins de visites sont prévues ce mois-ci.')
  hours.value = '24'
  quantity.value = '7'
  contact.value = 'Morgan Lee'
  note.value = t('Updated volunteer schedules are included with this forecast.', 'Les horaires de bénévolat mis à jour accompagnent ces prévisions.')
  project.value = {
    name: record.value?.title[locale.value] ?? '',
    goal: t('Improve access to community workshops and support residents in three communities.', 'Améliorer l’accès aux ateliers et soutenir la population dans trois communautés.'),
    partners: 'yes',
    description: t('Northern Learning Association will coordinate accessible virtual workshops.', 'L’Association d’apprentissage du Nord coordonnera des ateliers virtuels accessibles.'),
    plans: t('Winter workshops will continue in three communities. Forecast costs include accessible learning materials and facilitator time.', 'Les ateliers d’hiver se poursuivront dans trois communautés. Les coûts incluent le matériel accessible et le temps d’animation.'),
    contacts: [{ id: 1, name: 'Alex Morgan', email: 'alex.morgan@example.org' }, { id: 2, name: 'Jordan Lee', email: 'jordan.lee@example.org' }]
  }
}, { immediate: true })

watch([view, dialog], ([value, element]) => {
  if (!element) return
  if (value === 'withdraw' && !element.open) element.showModal()
  else if (value !== 'withdraw' && element.open) element.close()
}, { flush: 'post' })

async function go(next: string, keepDraft = true) {
  followingJourney = keepDraft
  try { await select(next) } finally { followingJourney = false }
  await nextTick()
  if (view.value !== 'withdraw') heading.value?.focus()
}
async function cancelWithdrawal() {
  await go('receipt')
  withdrawAction.value?.focus()
}
function manageTravel() {
  travelBefore.value = { amounts: amounts.value, travel: travel.value }
  void go('edit-travel')
}
function cancelTravel() {
  if (travelBefore.value) {
    amounts.value = travelBefore.value.amounts
    travel.value = travelBefore.value.travel
  }
  void go('revise')
}
function chooseFile() {
  const file = uploader.value?.files?.[0]
  attachment.value = file ? `${file.name} · ${file.type} · ${file.size} B` : ''
}
function clearFile() {
  attachment.value = ''
  fileVersion.value++
}
function nextAmounts() {
  if (state.value === 'edit-travel') {
    void go('travel-saved')
  } else if (revised.value) {
    void go('delivery-questions')
  } else if (amountEditor.value?.hasErrors) {
    attempted.value = true
    void nextTick(() => amountForm.value?.querySelector<HTMLElement>('.claim-errors a')?.focus())
  } else {
    void go(contributor.value ? 'before-review' : 'project-details')
  }
}
const comparison = computed(() => [
  {
    label: t('Forecast amount (CAD)', 'Montant prévu (CAD)'),
    before: earlier.value === 'returned' ? '$600.00' : '$1,200.00',
    after: '$300.00'
  },
  {
    label: t('Explanation', 'Explication'),
    before: t('Travel estimate for planned site visits.', 'Estimation pour les visites prévues.'),
    after: travel.value
  }
])
</script>

<template>
  <article v-if="record" class="portal-submission forecast-page">
    <DemoPageHeading :title="title" />
    <div class="claim-identity">
      <p><NuxtLink :to="agreementPath">{{ record.title[locale] }}</NuxtLink> <span>{{ record.reference }}</span></p>
      <p>{{ t('Planning and outlook', 'Planification et perspectives') }} · {{ viewer ? t('Viewer', 'Lecture seule') : contributor ? t('Contributor', 'Contributeur') : t('Manager', 'Gestionnaire') }}</p>
      <p v-if="revised || view === 'record' || view === 'compare'">{{ t('Record ID', 'Identifiant du dossier') }}: {{ displayRecordId('forecast', linkedForecast?.id ?? '303') }}</p>
      <div class="claim-status-line">
        <span class="claim-status" :class="status.tone">{{ status.text }}</span>
        <strong v-if="revised">{{ t('Version 2 draft', 'Brouillon de la version 2') }}</strong>
        <strong v-else-if="state === 'accepted' || view === 'compare'">{{ t('Version 3 accepted', 'Version 3 acceptée') }}</strong>
      </div>
    </div>

    <div ref="screen" tabindex="-1">
      <form v-if="view === 'amounts'" ref="amountForm" novalidate @submit.prevent.stop="nextAmounts">
        <p class="claim-step">{{ revised ? t('Step 2 of 4', 'Étape 2 sur 4') : t('Step 1 of 2', 'Étape 1 sur 2') }}</p>
        <h2>{{ t('Forecast', 'Prévisions') }}</h2>
        <PortalTextAction v-if="state === 'edit-travel'" @activate="cancelTravel">{{ t('Back to forecast breakdown', 'Retour à la ventilation des prévisions') }}</PortalTextAction>
        <gcds-notice v-else-if="revised" :lang="locale" notice-role="warning" notice-title-tag="h3" :notice-title="t('Changes requested', 'Modifications demandées')">
          <gcds-text margin-bottom="0">{{ t('Explain the revised travel estimate and confirm the updated forecast total.', 'Expliquez l’estimation révisée des déplacements et confirmez le total mis à jour.') }}</gcds-text>
        </gcds-notice>
        <PortalForecastAmounts ref="amountEditor" :key="state" v-model="amounts" v-model:travel="travel" :budget="record.value" :paid="record.paid" editable :corrections="attempted || state === 'amount-corrections'" :revised="revised" :revision-edit="state === 'edit-travel'" @edit-travel="manageTravel" />
        <section v-if="!revised" class="claim-section">
          <h3>{{ t('Attachments', 'Pièces jointes') }}</h3>
          <gcds-file-uploader :key="fileVersion" ref="uploader" :lang="locale" uploader-id="forecast-attachment" name="forecast-attachment" :label="t('Supporting documents', 'Documents justificatifs')" :hint="t('Simulated attachment. Only metadata is kept in the preview.', 'Pièce jointe simulée. Seules les métadonnées sont conservées dans cet aperçu.')" validate-on="other" @gcdsChange="chooseFile" />
          <p class="claim-small">{{ attachment || t('No attachment metadata recorded.', 'Aucune métadonnée de pièce jointe enregistrée.') }}</p>
          <gcds-button v-if="attachment" size="small" button-role="secondary" @gcdsClick="clearFile">{{ t('Remove supporting document', 'Retirer le document justificatif') }}</gcds-button>
        </section>
        <div class="claim-actions">
          <gcds-button v-if="!revised" size="small" button-role="secondary" @gcdsClick="saved = true">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
          <gcds-button type="submit" size="small" :button-role="revised ? 'primary' : 'secondary'">{{ state === 'edit-travel' ? t('Save forecast line', 'Enregistrer le poste de prévision') : revised ? t('Continue', 'Continuer') : t('Save and continue', 'Enregistrer et continuer') }}</gcds-button>
          <gcds-button v-if="state === 'edit-travel'" size="small" button-role="secondary" @gcdsClick="cancelTravel">{{ t('Cancel', 'Annuler') }}</gcds-button>
        </div>
      </form>

      <form v-else-if="view === 'project'" novalidate @submit.prevent.stop="go(contributor ? 'amount-corrections' : 'review')">
        <p class="claim-step">{{ t('Step 2 of 2', 'Étape 2 sur 2') }}</p>
        <h2>{{ contributor ? t('Project plans', 'Plans du projet') : t('Project details', 'Détails du projet') }}</h2>
        <PortalForecastProject v-model="project" editable :plans-only="contributor" />
        <div class="claim-actions">
          <PortalTextAction @activate="go(contributor ? 'amount-corrections' : 'forecast')">{{ t('Previous: forecast', 'Précédent : prévisions') }}</PortalTextAction>
          <gcds-button size="small" button-role="secondary" @gcdsClick="saved = true">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
          <gcds-button size="small" type="submit" :button-role="contributor ? 'secondary' : 'primary'">{{ contributor ? t('Save and continue', 'Enregistrer et continuer') : t('Save and review', 'Enregistrer et vérifier') }}</gcds-button>
        </div>
        <p v-if="contributor" class="claim-small">{{ t('A Manager can submit this forecast.', 'Un gestionnaire peut soumettre ces prévisions.') }}</p>
      </form>

      <template v-else-if="view === 'messages'">
        <PortalSubmissionConversation v-model="reply" v-model:sent-replies="sentReplies" :variant="viewer ? 'request-history' : state === 'response-saved' ? 'manager-saved' : state" :contributor="contributor" forecast @sent="record.id === notificationAgreement && resolveNotification('forecast')" @go="go($event === 'manager-saved' ? 'response-saved' : $event)" />
        <PortalTextAction v-if="route.query.from !== 'communications'" @activate="go(viewer ? 'viewer-snapshot' : contributor ? 'submitted-snapshot' : 'receipt')">{{ t('Back to forecast', 'Retour aux prévisions') }}</PortalTextAction>
      </template>

      <template v-else-if="view === 'questions'">
        <p class="claim-step">{{ state === 'volunteer-planning' ? t('Step 1 of 4', 'Étape 1 sur 4') : t('Step 3 of 4', 'Étape 3 sur 4') }}</p>
        <h2>{{ state === 'volunteer-planning' ? t('Volunteer planning', 'Planification du bénévolat') : t('Delivery', 'Livraison') }}</h2>
        <form novalidate @submit.prevent.stop="go(state === 'volunteer-planning' ? 'revise' : 'review-revision')">
          <template v-if="state === 'volunteer-planning'">
            <div class="claim-change"><strong>{{ t('Volunteer hours · Updated during review', 'Heures de bénévolat · Mises à jour pendant l’examen') }}</strong><p>{{ t('Reviewer’s suggestion', 'Suggestion de l’équipe de traitement') }}: 19</p><gcds-button size="small" button-role="secondary" @gcdsClick="hours = '19'">{{ t('Use suggestion', 'Utiliser la suggestion') }}</gcds-button></div>
            <gcds-input class="claim-select-field" :lang="locale" input-id="forecast-hours" name="forecast-hours" :label="t('Volunteer hours', 'Heures de bénévolat')" :value="hours" validate-on="other" @gcdsInput="hours = $event.detail" />
            <gcds-textarea class="claim-wide-field" :lang="locale" textarea-id="forecast-note" name="forecast-note" :label="t('Volunteer planning notes', 'Notes sur la planification du bénévolat')" :value.prop="note" :rows="4" validate-on="other" @gcdsInput="note = $event.detail" />
          </template>
          <template v-else>
            <h3>{{ t('Items delivered', 'Articles livrés') }}</h3>
            <div class="claim-change">
              <gcds-input class="claim-select-field" :lang="locale" input-id="forecast-quantity" name="forecast-quantity" :label="t('Folding tables · Revised quantity', 'Tables pliantes · Quantité révisée')" :value="quantity" required validate-on="other" @gcdsInput="quantity = $event.detail" />
            </div>
            <h3>{{ t('Delivery contacts', 'Personnes-ressources pour la livraison') }}</h3>
            <gcds-input class="claim-wide-field" :lang="locale" input-id="forecast-contact" name="forecast-contact" :label="t('Contact name', 'Nom de la personne-ressource')" :value="contact" required validate-on="other" @gcdsInput="contact = $event.detail" />
          </template>
          <div class="claim-actions"><gcds-button size="small" type="submit">{{ state === 'volunteer-planning' ? t('Continue', 'Continuer') : t('Review revision', 'Vérifier la révision') }}</gcds-button></div>
        </form>
      </template>

      <template v-else-if="view === 'record'">
        <h2>{{ state === 'accepted' ? t('Submission accepted', 'Soumission acceptée') : state === 'returned' ? t('Returned for changes', 'Retournées pour modification') : t('Under review', 'En cours d’examen') }}</h2>
        <gcds-notice :lang="locale" :notice-role="state === 'accepted' ? 'success' : state === 'returned' ? 'warning' : 'info'" notice-title-tag="h3" :notice-title="state === 'accepted' ? t('Version 3 accepted', 'Version 3 acceptée') : state === 'returned' ? t('Changes requested', 'Modifications demandées') : t('Under review', 'En cours d’examen')">
          <gcds-text margin-bottom="0">{{ state === 'accepted' ? t('Morgan Lee accepted version 3 on Nov 22, 2026.', 'Morgan Lee a accepté la version 3 le 22 nov. 2026.') : state === 'returned' ? t('Explain the revised travel estimate and confirm the updated forecast total.', 'Expliquez l’estimation révisée des déplacements et confirmez le total mis à jour.') : t('Morgan Lee started reviewing version 1 on Nov 17, 2026.', 'Morgan Lee a commencé à examiner la version 1 le 17 nov. 2026.') }}</gcds-text>
        </gcds-notice>
        <dl class="claim-facts lined"><dt>{{ t('Forecast total', 'Total des prévisions') }}</dt><dd>CAD {{ state === 'accepted' ? '$56,800.00' : state === 'returned' ? '$57,100.00' : '$57,700.00' }}</dd></dl>
        <div class="claim-actions">
          <gcds-button v-if="state !== 'reviewing'" size="small" @gcdsClick="go(state === 'accepted' ? 'compare' : 'volunteer-planning')">{{ state === 'accepted' ? t('Compare versions', 'Comparer les versions') : t('Review changes and revise', 'Vérifier les modifications et réviser') }}</gcds-button>
          <PortalTextAction v-if="state !== 'accepted'" @activate="go('submitted-snapshot')">{{ t('View submitted version 1', 'Voir la version 1 soumise') }}</PortalTextAction>
        </div>
      </template>

      <template v-else-if="view === 'compare'">
        <h2>{{ t('Compare versions', 'Comparer les versions') }}</h2>
        <p class="claim-prose">{{ t('Compare two saved snapshots. Changes are grouped by line item and additional questions.', 'Comparez deux instantanés enregistrés. Les modifications sont regroupées par poste et par question supplémentaire.') }}</p>
        <form class="claim-columns" novalidate @submit.prevent>
          <gcds-select :lang="locale" select-id="forecast-earlier" name="forecast-earlier" :label="t('Earlier snapshot', 'Instantané antérieur')" :value="earlier" validate-on="other" @gcdsChange="earlier = $event.detail">
            <option value="returned">{{ t('Return snapshot 1 · Nov 18', 'Instantané du retour 1 · 18 nov.') }}</option><option value="original">{{ t('Version 1 · Nov 1', 'Version 1 · 1er nov.') }}</option>
          </gcds-select>
          <gcds-select :lang="locale" select-id="forecast-later" name="forecast-later" :label="t('Later snapshot', 'Instantané ultérieur')" :value="later" validate-on="other" @gcdsChange="later = $event.detail">
            <option value="revised">{{ t('Version 2 · Nov 19', 'Version 2 · 19 nov.') }}</option><option value="accepted">{{ t('Version 3 · Nov 22', 'Version 3 · 22 nov.') }}</option>
          </gcds-select>
        </form>
        <h3>{{ t('Line-item changes', 'Modifications des postes') }}</h3>
        <section class="claim-change">
          <h4>{{ t('Travel · December 2026', 'Déplacements · Décembre 2026') }}</h4>
          <gcds-table filter :lang="locale" :columns.prop="[{ field: 'label', header: t('Changed field', 'Champ modifié'), rowHeader: true }, { field: 'before', header: earlier === 'returned' ? t('Before · Return snapshot 1', 'Avant · Instantané du retour 1') : t('Before · Version 1', 'Avant · Version 1') }, { field: 'after', header: later === 'revised' ? t('After · Version 2', 'Après · Version 2') : t('After · Version 3', 'Après · Version 3') }]" :data.prop="comparison" />
        </section>
        <h3>{{ t('Additional question changes', 'Modifications aux questions supplémentaires') }}</h3>
        <p class="claim-change">{{ t('Volunteer hours', 'Heures de bénévolat') }} · {{ earlier === 'returned' ? '19' : '18' }} → 24</p>
        <h3>{{ t('Structured answer changes', 'Modifications aux réponses structurées') }}</h3>
        <p class="claim-change">{{ t('Folding tables · Quantity', 'Tables pliantes · Quantité') }} · 6 → 7</p>
        <p class="claim-change">{{ t('Delivery contacts · Camille Roy removed', 'Personnes-ressources · Camille Roy retirée') }}</p>
        <p class="claim-change">{{ t('Items delivered · Portable lectern added', 'Articles livrés · Lutrin portatif ajouté') }}</p>
        <PortalTextAction @activate="go('accepted')">{{ t('Back to accepted submission', 'Retour à la soumission acceptée') }}</PortalTextAction>
      </template>

      <template v-else>
        <template v-if="view === 'review'">
          <p v-if="revised" class="claim-step">{{ t('Step 4 of 4', 'Étape 4 sur 4') }}</p>
          <h2>{{ revised ? t('Review', 'Vérification') : t('Review and submit', 'Vérifier et soumettre') }}</h2>
          <p>{{ t('Review each form and the supporting details.', 'Vérifiez chaque formulaire et les renseignements justificatifs.') }}</p>
          <h3 v-if="!revised">{{ t('Forms to review', 'Formulaires à vérifier') }}</h3>
          <PortalTextAction v-if="!revised" @activate="go('forecast')">{{ t('Edit Forecast', 'Modifier les prévisions') }}</PortalTextAction>
        </template>
        <template v-else-if="receipt">
          <gcds-notice :lang="locale" :notice-role="state === 'withdrawn' ? 'info' : 'success'" notice-title-tag="h2" :notice-title="state === 'withdrawn' ? t('Submission withdrawn', 'Soumission retirée') : t('Submission received (simulated)', 'Soumission reçue (simulation)')">
            <gcds-text margin-bottom="0">{{ state === 'withdrawn' ? t('The submitted answers and status history are retained.', 'Les réponses soumises et l’historique des états sont conservés.') : t('Nothing was sent to a government service.', 'Rien n’a été transmis à un service gouvernemental.') }}</gcds-text>
          </gcds-notice>
          <h2 v-if="state === 'withdrawn'" class="claim-section">{{ t('Original submitted answers', 'Réponses soumises initialement') }}</h2>
        </template>
        <template v-else>
          <p class="claim-step">{{ showProject || state === 'resubmitted-breakdown' ? (resubmitted ? t('Step 2 of 3', 'Étape 2 sur 3') : t('Step 2 of 2', 'Étape 2 sur 2')) : state === 'resubmitted-questions' ? t('Step 3 of 3', 'Étape 3 sur 3') : resubmitted ? t('Step 1 of 3', 'Étape 1 sur 3') : t('Step 1 of 2', 'Étape 1 sur 2') }}</p>
          <h2>{{ showProject ? t('Project plans', 'Plans du projet') : state === 'resubmitted-planning' ? t('Volunteer planning', 'Planification du bénévolat') : state === 'resubmitted-questions' ? t('Additional questions', 'Questions supplémentaires') : t('Forecast', 'Prévisions') }}</h2>
          <gcds-notice :lang="locale" notice-role="info" notice-title-tag="h3" :notice-title="t('Submitted answers', 'Réponses soumises')">
            <gcds-text margin-bottom="0">{{ t('These answers were captured when the forecast was submitted.', 'Ces réponses ont été enregistrées lors de la soumission des prévisions.') }}</gcds-text>
          </gcds-notice>
        </template>
        <PortalForecastAmounts v-if="showAmounts" :key="state" v-model="amounts" v-model:travel="travel" :budget="record.value" :paid="record.paid" :revised="revised || resubmitted" />
        <section v-if="showAmounts && !revised" class="claim-section">
          <h3>{{ t('Attachments', 'Pièces jointes') }}</h3>
          <p>{{ attachment || t('No attachment metadata recorded.', 'Aucune métadonnée de pièce jointe enregistrée.') }}</p>
        </section>
        <PortalTextAction v-if="view === 'review' && !revised" @activate="go('project-details')">{{ t('Edit Project details', 'Modifier les détails du projet') }}</PortalTextAction>
        <PortalForecastProject v-if="showProject" v-model="project" :plans-only="submittedProject" />
        <dl v-if="revised || state === 'resubmitted-planning' || state === 'resubmitted-questions'" class="claim-facts">
          <dt>{{ t('Volunteer hours', 'Heures de bénévolat') }}</dt><dd>{{ hours }}</dd>
          <dt>{{ t('Volunteer planning notes', 'Notes sur la planification du bénévolat') }}</dt><dd>{{ note }}</dd>
          <template v-if="state !== 'resubmitted-planning'">
            <dt>{{ t('Folding tables', 'Tables pliantes') }}</dt><dd>{{ quantity }}</dd>
            <dt>{{ t('Delivery contact', 'Personne-ressource pour la livraison') }}</dt><dd>{{ contact }}</dd>
          </template>
        </dl>
        <div v-if="view === 'review'" class="claim-actions">
          <PortalTextAction @activate="go(revised ? 'delivery-questions' : 'project-details')">{{ t('Previous', 'Précédent') }}</PortalTextAction>
          <gcds-button size="small" button-role="secondary" @gcdsClick="saved = true">{{ t('Save draft', 'Enregistrer le brouillon') }}</gcds-button>
          <gcds-button size="small" @gcdsClick="go(revised ? 'resubmitted-planning' : 'receipt')">{{ revised ? t('Submit revision (simulated)', 'Soumettre la révision (simulation)') : t('Submit (simulated)', 'Soumettre (simulation)') }}</gcds-button>
        </div>
        <div v-if="view === 'submitted'" class="claim-actions">
          <PortalTextAction v-if="state === 'submitted-snapshot' || state === 'viewer-snapshot'" @activate="go(viewer ? 'viewer-project' : 'submitted-project')">{{ t('Next: project plans', 'Suivant : plans du projet') }}</PortalTextAction>
          <PortalTextAction v-if="submittedProject" @activate="go(viewer ? 'viewer-snapshot' : 'submitted-snapshot')">{{ t('Previous: forecast', 'Précédent : prévisions') }}</PortalTextAction>
          <PortalTextAction v-if="contributor" @activate="go('resume-draft', false)">{{ t('Resume draft', 'Reprendre le brouillon') }}</PortalTextAction>
          <PortalTextAction v-if="state === 'resubmitted-planning'" @activate="go('resubmitted-breakdown')">{{ t('Next: forecast', 'Suivant : prévisions') }}</PortalTextAction>
          <PortalTextAction v-if="state === 'resubmitted-breakdown'" @activate="go('resubmitted-questions')">{{ t('Next: additional questions', 'Suivant : questions supplémentaires') }}</PortalTextAction>
          <PortalTextAction v-if="state === 'resubmitted-questions'" @activate="go('resubmitted-breakdown')">{{ t('Previous: forecast', 'Précédent : prévisions') }}</PortalTextAction>
        </div>
      </template>

      <gcds-details v-if="receipt || view === 'record' || view === 'compare' || state === 'resubmitted-questions'" class="claim-history" :lang="locale" :details-title="t('Status history', 'Historique des états')">
        <ol class="claim-timeline">
          <li v-if="state !== 'receipt'">{{ status.text }}</li>
          <li>{{ t('Version 1 submitted · Nov 1, 2026', 'Version 1 soumise · 1er nov. 2026') }}</li>
        </ol>
      </gcds-details>
      <div v-if="state === 'receipt'" class="claim-actions">
        <gcds-button ref="withdrawAction" size="small" button-role="danger" @gcdsClick="go('withdraw-confirmation')">{{ t('Withdraw submission', 'Retirer la soumission') }}</gcds-button>
      </div>
      <p v-if="saved" role="status" class="claim-save">{{ t('Draft saved (simulated).', 'Brouillon enregistré (simulation).') }}</p>
      <p v-if="backToRevisions || route.query.from === 'communications'" class="claim-back"><NuxtLink :to="agreementSectionPath">{{ backToRevisions ? t('Back to Revisions', 'Retour aux révisions') : t('Back to Communications', 'Retour aux communications') }}</NuxtLink></p>
      <p v-else class="claim-back"><NuxtLink :to="agreementPath">{{ t('Back to agreement', 'Retour à l’entente') }}</NuxtLink></p>
    </div>

    <dialog ref="withdrawDialog" aria-labelledby="forecast-withdraw-title" @cancel.prevent="cancelWithdrawal">
      <h2 id="forecast-withdraw-title">{{ t('Withdraw submission?', 'Retirer la soumission?') }}</h2>
      <p><strong>{{ linkedForecast ? title : `${forecastTitle[locale]} · ${displayRecordId('forecast', '303')}` }}</strong></p>
      <p>{{ t('The original submitted answers and status history will be retained. This change is simulated.', 'Les réponses soumises initialement et l’historique seront conservés. Ce changement est simulé.') }}</p>
      <div class="claim-actions">
        <gcds-button size="small" button-role="secondary" autofocus @gcdsClick="cancelWithdrawal">{{ t('Cancel', 'Annuler') }}</gcds-button>
        <gcds-button size="small" button-role="danger" @gcdsClick="go('withdrawn')">{{ t('Withdraw submission', 'Retirer la soumission') }}</gcds-button>
      </div>
    </dialog>
  </article>
</template>

<style src="~/assets/css/submission.css"></style>

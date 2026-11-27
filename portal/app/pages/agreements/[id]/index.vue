<script setup lang="ts">
import { agreements } from '~/fixtures/agreements'
import { agreementDetailPreview } from '~/preview/agreement'
import { linkedClaims } from '~/preview/claim'
import { forecastTitle } from '~/preview/forecast'

definePageMeta({ designPreview: { options: agreementDetailPreview, resetQuery: ['section'] } })

const route = useRoute()
const router = useRouter()
const { locale, portalPath } = usePortalLocale()
const { active } = usePortalPreview()
const record = computed(() => agreements.find(item => item.id === route.params.id))
watch(record, value => {
  if (!value) void router.replace(portalPath('/agreements'))
}, { immediate: true })

const state = computed(() => active.value?.id ?? 'profile')
const profile = computed(() => route.query.section === 'profile' || (state.value === 'profile' && route.query.section !== 'claims'))
const restricted = computed(() => state.value === 'viewer' || state.value === 'partial')
const contributor = computed(() => state.value === 'contributor')
const showAttention = computed(() => !profile.value && (state.value === 'work' || contributor.value))
const shownAll = ref(false)
const attentionHeading = useTemplateRef('attentionHeading')
const dialog = useTemplateRef('dialog')
const dialogTitle = ref('')
const dialogBody = ref('')
watch([state, () => route.params.id, profile], () => {
  shownAll.value = false
  dialog.value?.close()
})

const c = computed(() => locale.value === 'fr' ? {
  workspace: 'Travail sur l’entente', profile: 'Profil', agreementProfile: 'Profil de l’entente',
  claims: 'Demandes de remboursement', forecasts: 'Prévisions', budgets: 'Soumissions budgétaires', other: 'Autres formulaires',
  attention: 'Requiert votre attention', items: 'éléments', item: 'élément', all: 'Voir les 4 éléments',
  respond: 'Répondre à la demande', prepare: 'Préparer une réponse',
  start: 'Commencer une demande', newClaim: 'Nouvelle demande de remboursement', newHint: 'Déclarez des dépenses pour cette entente.',
  history: 'Demandes en cours et terminées', empty: 'Aucune demande de remboursement',
  emptyHint: 'Les demandes pour cette entente s’afficheront ici. Commencez une demande pour créer le premier brouillon.',
  viewer: 'Accès en lecture seule', viewerHint: 'Vous pouvez consulter les demandes enregistrées et leur historique.',
  partial: 'Demandes · Accès en lecture seule', partialHint: 'Vous pouvez consulter les demandes. Vous pouvez préparer des brouillons de prévisions.',
  contributor: 'Accès de contributeur', contributorHint: 'Vous pouvez créer et modifier des brouillons. Un gestionnaire soumet les demandes et envoie les réponses.',
  breakdown: 'Ventilation financière par année', cad: 'Montants en dollars canadiens (CAD)',
  year: 'Exercice', value: 'Valeur de l’entente', forecasted: 'Prévu', spent: 'Dépensé', total: 'Total',
  inaccessible: 'Impossible d’accéder à l’entente', inaccessibleTitle: 'Cette entente n’est pas accessible',
  inaccessibleHint: 'Vérifiez que vous utilisez la bonne organisation. Si vous ne pouvez toujours pas ouvrir cette entente, demandez à votre administrateur de vérifier votre accès.',
  agreements: 'Ententes',
  view: 'Voir la soumission', demo: 'Aperçu simulé', close: 'Fermer', updated: 'Mis à jour le', recordId: 'Identifiant du dossier',
} : {
  workspace: 'Agreement work', profile: 'Profile', agreementProfile: 'Agreement profile',
  claims: 'Claims', forecasts: 'Forecasts', budgets: 'Budget Submissions', other: 'Other Forms',
  attention: 'Needs your attention', items: 'items', item: 'item', all: 'View all 4 items',
  respond: 'Respond to request', prepare: 'Prepare response',
  start: 'Start a claim', newClaim: 'New claim', newHint: 'Report expenses for this agreement.',
  history: 'Claims in progress and completed', empty: 'No claims yet',
  emptyHint: 'Claims for this agreement will appear here. Select Start a claim to create the first draft.',
  viewer: 'Viewer access', viewerHint: 'You can view recorded claims and their history.',
  partial: 'Claims · Viewer access', partialHint: 'You can view claims. You have Contributor access to Forecasts, where you can prepare drafts.',
  contributor: 'Contributor access', contributorHint: 'You can create and edit draft claims. A Manager submits claims and sends responses.',
  breakdown: 'Financial breakdown by year', cad: 'Amounts in Canadian dollars (CAD)',
  year: 'Fiscal year', value: 'Agreement value', forecasted: 'Forecasted', spent: 'Spent', total: 'Total',
  inaccessible: 'Agreement cannot be accessed', inaccessibleTitle: 'This agreement can’t be accessed',
  inaccessibleHint: 'Check that you’re using the right organization. If you still can’t open this agreement, ask your organization administrator to check your access.',
  agreements: 'Agreements',
  view: 'View submission', demo: 'Simulated preview', close: 'Close', updated: 'Updated', recordId: 'Record ID',
})

const workLinks = computed(() => {
  const lang = locale.value === 'fr' ? 'fr' : undefined
  const baseScenario = state.value === 'work' || state.value === 'profile'
  const profileQuery = baseScenario ? { lang } : { lang, preview: state.value, section: 'profile' }
  const claimsQuery = baseScenario ? { lang, preview: 'work' } : { lang, preview: state.value, section: 'claims' }
  return [
    { label: c.value.profile, current: profile.value, to: { query: profileQuery } },
    { label: c.value.claims, current: !profile.value, to: { query: claimsQuery } },
    { label: c.value.forecasts, to: forecastPath(contributor.value || state.value === 'partial' ? 'before-review' : restricted.value ? 'viewer-snapshot' : 'forecast') },
    ...state.value === 'partial' ? [] : [{ label: c.value.budgets }, { label: c.value.other }]
  ]
})
const currency = computed(() => new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', {
  style: 'currency', currency: 'CAD', maximumFractionDigits: 0
}))
const columns = computed(() => [
  { field: 'year', header: c.value.year, rowHeader: true },
  { field: 'value', header: c.value.value },
  { field: 'forecasted', header: c.value.forecasted },
  { field: 'spent', header: c.value.spent }
])
const finances = computed(() => {
  if (!record.value) return []
  const first = Math.min(record.value.value, 65000)
  const second = record.value.value - first
  const amounts = [
    { year: '2026–27', value: first, forecasted: Math.max(0, first - 5000), spent: record.value.paid },
    { year: '2027–28', value: second, forecasted: Math.max(0, second - 5000), spent: 0 },
    { year: c.value.total, value: record.value.value, forecasted: Math.max(0, first - 5000) + Math.max(0, second - 5000), spent: record.value.paid }
  ]
  return amounts.map(row => ({
    year: row.year, value: currency.value.format(row.value), forecasted: currency.value.format(row.forecasted), spent: currency.value.format(row.spent)
  }))
})

const requests = [
  { id: 'october', title: linkedClaims.october.title, context: { en: 'Claims · Nov 18', fr: 'Demandes · 18 nov.' }, note: { en: 'Back office requested a missing receipt.', fr: 'L’équipe de traitement a demandé un reçu manquant.' } },
  { id: 'progress', title: { en: 'Progress report', fr: 'Rapport d’étape' }, context: { en: 'Other Forms · Nov 15', fr: 'Autres formulaires · 15 nov.' }, note: { en: 'Back office requested the updated participant count.', fr: 'L’équipe de traitement a demandé le nombre à jour de participants.' } },
  { id: 'budget', title: { en: 'Project budget', fr: 'Budget du projet' }, context: { en: 'Budget Submissions · Nov 12', fr: 'Soumissions budgétaires · 12 nov.' }, note: { en: 'A revised estimate is requested.', fr: 'Une estimation révisée est demandée.' } },
  { id: 'forecast', title: forecastTitle, context: { en: 'Forecasts · Nov 9', fr: 'Prévisions · 9 nov.' }, note: { en: 'Confirm expected spending for next month.', fr: 'Confirmez les dépenses prévues pour le mois prochain.' } }
]
const visibleRequests = computed(() => requests.slice(0, contributor.value ? 1 : shownAll.value ? 4 : 2))
const claimHistory = [
  { ...linkedClaims.september, status: { en: 'In review', fr: 'En cours d’examen' }, next: { en: 'Back office has the next action', fr: 'L’équipe de traitement doit agir' }, note: { en: 'Revision 2 received. No action is needed right now.', fr: 'Révision 2 reçue. Aucune action n’est requise.' }, date: '2026-11-14', accepted: false },
  { ...linkedClaims.august, status: { en: 'Accepted', fr: 'Acceptée' }, next: { en: 'Complete', fr: 'Terminée' }, note: { en: 'Back office accepted the revised claim.', fr: 'L’équipe de traitement a accepté la demande révisée.' }, date: '2026-11-10', accepted: true }
]
const dates = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeZone: 'UTC' }))
const heading = computed(() => state.value === 'inaccessible' ? c.value.inaccessible : record.value?.title[locale.value])
useHead(() => ({ title: heading.value ?? c.value.agreements }))

async function showAllRequests() {
  shownAll.value = true
  await nextTick()
  attentionHeading.value?.focus()
}

function forecastPath(preview: string) {
  return portalPath(`/agreements/${record.value?.id}/forecasts`, { preview })
}

function claimPath(preview: string, claim?: string) {
  return portalPath(`/agreements/${record.value?.id}/claims`, claim ? { preview, claim } : { preview })
}

function openMock(title: string, body: string) {
  dialogTitle.value = title
  dialogBody.value = body
  dialog.value?.showModal()
}
</script>

<template>
  <template v-if="record">
    <template v-if="state === 'inaccessible'">
      <PortalPageHeading :title="c.inaccessible" />
      <gcds-notice :lang="locale" notice-role="danger" notice-title-tag="h2" :notice-title="c.inaccessibleTitle">
        <gcds-text margin-bottom="0">{{ c.inaccessibleHint }}</gcds-text>
      </gcds-notice>
    </template>

    <template v-else>
      <PortalPageHeading :title="record.title[locale]" />
      <gcds-text size="small" text-role="secondary">{{ record.reference }}</gcds-text>

      <section v-if="showAttention" class="agreement-panel attention-panel">
        <div ref="attentionHeading" class="attention-heading" tabindex="-1">
          <gcds-heading tag="h2" margin-top="0" margin-bottom="0">{{ c.attention }}</gcds-heading>
          <span>{{ contributor ? `1 ${c.item}` : `4 ${c.items}` }}</span>
        </div>
        <article v-for="request in visibleRequests" :key="request.id" class="attention-row">
          <div>
            <h3>
              <NuxtLink v-if="request.id === 'october'" :to="claimPath('submitted-thread', linkedClaims.october.id)">{{ request.title[locale] }}</NuxtLink>
              <NuxtLink v-else-if="request.id === 'forecast'" :to="forecastPath('respond')">{{ request.title[locale] }}</NuxtLink>
              <PortalTextAction v-else @activate="openMock(request.title[locale], request.note[locale])">{{ request.title[locale] }}</PortalTextAction>
            </h3>
            <p>{{ request.context[locale] }}</p>
            <p>{{ request.note[locale] }} <template v-if="contributor">{{ locale === 'fr' ? 'Un gestionnaire peut envoyer votre réponse.' : 'A Manager can send your response.' }}</template></p>
          </div>
          <NuxtLink v-if="request.id === 'october'" :to="claimPath(contributor ? 'contributor-response' : 'respond', linkedClaims.october.id)">{{ contributor ? c.prepare : c.respond }}</NuxtLink>
          <NuxtLink v-else-if="request.id === 'forecast'" :to="forecastPath('respond')">{{ c.respond }}</NuxtLink>
          <PortalTextAction v-else @activate="openMock(request.title[locale], request.note[locale])">{{ contributor ? c.prepare : c.respond }}</PortalTextAction>
        </article>
        <PortalTextAction v-if="!contributor && !shownAll" @activate="showAllRequests">{{ c.all }}</PortalTextAction>
      </section>

      <div class="agreement-workspace">
        <PortalAgreementWorkNav :label="c.workspace" :items="workLinks" />
        <section v-if="profile" class="workspace-content">
          <gcds-heading tag="h2" margin-top="0">{{ c.agreementProfile }}</gcds-heading>
          <gcds-text>{{ record.description[locale] }}</gcds-text>
          <gcds-heading tag="h3" margin-top="0">{{ c.breakdown }}</gcds-heading>
          <gcds-text size="small">{{ c.cad }}</gcds-text>
          <gcds-table :lang="locale" :columns.prop="columns" :data.prop="finances" />
        </section>

        <section v-else class="workspace-content">
          <gcds-heading tag="h2" margin-top="0">{{ c.claims }}</gcds-heading>
          <div v-if="restricted || contributor" class="agreement-panel access-panel">
            <strong>{{ state === 'partial' ? c.partial : contributor ? c.contributor : c.viewer }}</strong>
            <p>{{ state === 'partial' ? c.partialHint : contributor ? c.contributorHint : c.viewerHint }}</p>
          </div>
          <div v-if="!restricted" class="agreement-panel">
            <gcds-heading tag="h3" margin-bottom="100" margin-top="0">{{ c.newClaim }}</gcds-heading>
            <gcds-text size="small" margin-bottom="100">{{ c.newHint }}</gcds-text>
            <NuxtLink v-slot="{ href, navigate }" :to="claimPath(contributor ? 'contributor-new' : 'new-progress')" custom>
              <gcds-button size="small" type="link" :href="href" @click="navigate">{{ c.start }}</gcds-button>
            </NuxtLink>
          </div>
          <gcds-heading tag="h3" margin-top="0">{{ c.history }}</gcds-heading>
          <gcds-notice v-if="state === 'no-claims'" :lang="locale" notice-role="info" notice-title-tag="h4" :notice-title="c.empty">
            <gcds-text margin-bottom="0">{{ c.emptyHint }}</gcds-text>
          </gcds-notice>
          <template v-else>
            <PortalAgreementRecord
              v-for="claim in claimHistory"
              :key="claim.id"
              :title="claim.title[locale]"
              :status="claim.status[locale]"
              :accepted="claim.accepted"
              :next="claim.next[locale]"
              :note="claim.note[locale]"
              :metadata="`${c.updated} ${dates.format(new Date(claim.date))} · ${c.recordId}: ${claim.id}`"
              :view-label="c.view"
              :to="claimPath(restricted ? 'viewer-progress' : claim.accepted ? 'accepted' : 'reviewing', claim.id)"
            />
          </template>
        </section>
      </div>

      <dialog ref="dialog" aria-labelledby="agreement-mock-dialog">
        <gcds-heading id="agreement-mock-dialog" tag="h2">{{ dialogTitle }}</gcds-heading>
        <gcds-text>{{ c.demo }} · {{ dialogBody }}</gcds-text>
        <gcds-button @gcdsClick="dialog?.close()">{{ c.close }}</gcds-button>
      </dialog>
    </template>
  </template>
</template>

<style scoped>
.agreement-workspace {
  display: grid;
  grid-template-columns: minmax(11rem, 23.2%) minmax(0, 1fr);
  gap: 2.25rem;
  margin-top: var(--gcds-spacing-300);
}
.workspace-content, .attention-panel {
  --gcds-heading-h2-desktop: var(--gcds-heading-h3-desktop);
  --gcds-heading-h2-mobile: var(--gcds-heading-h3-mobile);
  --gcds-heading-role-primary: #26374a;
  color: #26374a;
}
.agreement-panel {
  padding: var(--gcds-spacing-300);
  margin-bottom: var(--gcds-spacing-200);
  background: #eef0f2;
}
.attention-panel { padding: var(--gcds-spacing-200) var(--gcds-spacing-250); }
.attention-heading, .attention-row {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  justify-content: space-between;
  gap: var(--gcds-spacing-100) var(--gcds-spacing-300);
}
.attention-heading > span { padding-top: .25rem; }
@media (width >= 48em) {
  .attention-heading, .attention-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(10rem, 20%); }
  .attention-row > :last-child { justify-self: start; }
}
.attention-row {
  border-bottom: 1px solid #d6d9dc;
  padding: var(--gcds-spacing-150) 0;
}
.attention-row:last-of-type { margin-bottom: var(--gcds-spacing-100); }
.attention-row a { font-weight: 700; }
.attention-row h3 { font: var(--gcds-font-text); margin: 0; }
.attention-panel, .attention-panel p, .access-panel p { font: var(--gcds-font-text-small); }
.attention-panel p, .access-panel p { margin: .125rem 0 0; color: var(--gcds-text-primary); }
@media (width < 48em) { .agreement-workspace { grid-template-columns: minmax(0, 1fr); } }
</style>

<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { agreements } from '~/fixtures/agreements'
import { designedAgreementFormId, designedAgreementId } from '~/fixtures/designed-forms'
import { notificationAgreement, notifications } from '~/fixtures/notifications'
import { agreementDetailPreview } from '~/preview/agreement'
import { claimTitle, formatClaimTitle, linkedClaims } from '~/preview/claim'
import { forecastRecords, formatForecastTitle } from '~/preview/forecast'

definePageMeta({ designPreview: { options: agreementDetailPreview, resetQuery: ['section'] } })

const route = useRoute()
const router = useRouter()
const { locale, portalPath } = usePortalLocale()
const { active } = usePortalPreview()
const record = computed(() => agreements.find(item => item.id === readRouteId('agreement', route.params.id)))
watch(record, value => {
  if (!value) void router.replace(portalPath('/agreements'))
}, { immediate: true })

const state = computed(() => active.value?.id ?? 'profile')
const { resolved } = usePortalNotifications()
const tableSearch = ref('')
const filters = ref({ topic: '', status: '', date: '' })
watch([() => readRouteId('agreement', route.params.id), () => route.query.section, state], () => {
  tableSearch.value = ''
  filters.value = { topic: '', status: '', date: '' }
})
watch(locale, () => { filters.value = { topic: '', status: '', date: '' } })
const revisions = computed(() => route.query.section === 'revisions')
const communications = computed(() => route.query.section === 'communications')
const forecasts = computed(() => route.query.section === 'forecasts')
const profile = computed(() => !revisions.value && !communications.value && !forecasts.value && (route.query.section === 'profile' || (state.value === 'profile' && route.query.section !== 'claims')))
const listRestricted = computed(() => forecasts.value ? state.value === 'viewer' : restricted.value)
const listContributor = computed(() => contributor.value || (forecasts.value && state.value === 'partial'))
const restricted = computed(() => state.value === 'viewer' || state.value === 'partial')
const contributor = computed(() => state.value === 'contributor')
const c = computed(() => locale.value === 'fr' ? {
  workspace: 'Travail sur l’entente', profile: 'Profil', agreementProfile: 'Profil de l’entente',
  claims: 'Demandes de remboursement', forecasts: 'Prévisions', budgets: 'Soumissions budgétaires', other: 'Autres formulaires',
  start: 'Commencer une demande', newClaim: 'Nouvelle demande de remboursement', newHint: 'Déclarez des dépenses pour cette entente.',
  searchRevisions: 'Rechercher des révisions', noRecords: 'Aucun résultat ne correspond à votre recherche ou à vos filtres.',
  searchMessages: 'Rechercher des conversations', topic: 'Thème', status: 'État', lastMessage: 'Dernier message', subject: 'Objet',
  pending: 'En attente', resolved: 'Résolue', revisions: 'Révisions', revisionAccess: 'Un gestionnaire peut consulter les soumissions retournées pour modification.', submission: 'Soumission', dateReturned: 'Date de retour', returned: 'Retournée pour modification',
  newForecast: 'Nouvelles prévisions', forecastHint: 'Estimez les dépenses pour cette entente.', startForecast: 'Commencer des prévisions',
  forecastHistory: 'Prévisions en cours et terminées', resumeForecast: 'Reprendre le brouillon',
  forecastViewer: 'Vous pouvez consulter les prévisions enregistrées et leur historique.',
  forecastContributor: 'Vous pouvez créer ou modifier un brouillon. Un gestionnaire soumet les prévisions.',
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
  view: 'Voir la soumission', updated: 'Mis à jour le',
} : {
  workspace: 'Agreement work', profile: 'Profile', agreementProfile: 'Agreement profile',
  claims: 'Claims', forecasts: 'Forecasts', budgets: 'Budget Submissions', other: 'Other Forms',
  start: 'Start a claim', newClaim: 'New claim', newHint: 'Report expenses for this agreement.',
  searchRevisions: 'Search revisions', noRecords: 'No records match your search or filters.',
  searchMessages: 'Search conversations', topic: 'Topic', status: 'Status', lastMessage: 'Last message', subject: 'Subject',
  pending: 'Pending', resolved: 'Resolved', revisions: 'Revisions', revisionAccess: 'A Manager can view submissions returned for revision.', submission: 'Submission', dateReturned: 'Date returned', returned: 'Returned for revision',
  newForecast: 'New forecast', forecastHint: 'Estimate expenses for this agreement.', startForecast: 'Start a forecast',
  forecastHistory: 'Forecasts in progress and completed', resumeForecast: 'Resume draft',
  forecastViewer: 'You can view recorded forecasts and their history.',
  forecastContributor: 'You can create or edit a draft. A Manager submits forecasts.',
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
  view: 'View submission', updated: 'Updated',
})

const workLinks = computed(() => {
  const lang = locale.value === 'fr' ? 'fr' : undefined
  const baseScenario = state.value === 'work' || state.value === 'profile'
  const profileQuery = baseScenario ? { lang } : { lang, preview: state.value, section: 'profile' }
  const claimsQuery = baseScenario ? { lang, preview: 'work' } : { lang, preview: state.value, section: 'claims' }
  return [
    { label: c.value.profile, current: profile.value, to: { query: profileQuery } },
    { label: c.value.claims, current: !profile.value && !forecasts.value && !communications.value && !revisions.value, to: { query: claimsQuery } },
    { label: c.value.forecasts, current: forecasts.value, to: { query: { lang, preview: baseScenario ? undefined : state.value, section: 'forecasts' } } },
    { label: 'Communications', current: communications.value, to: { query: { lang, preview: baseScenario ? undefined : state.value, section: 'communications' } } },
    ...restricted.value || contributor.value ? [] : [{ label: c.value.revisions, current: revisions.value, to: { query: { lang, section: 'revisions' } } }],
    ...state.value === 'partial' ? [] : [{ label: c.value.budgets }, {
      label: c.value.other,
      to: record.value?.id === designedAgreementId && !restricted.value && !contributor.value
        ? portalPath(`/agreements/${designedAgreementId}/forms/${designedAgreementFormId}`) : undefined
    }]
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

const claimHistory = [
  { ...linkedClaims.september, status: { en: 'In review', fr: 'En cours d’examen' }, next: { en: 'Back office has the next action', fr: 'L’équipe de traitement doit agir' }, note: { en: 'Revision 2 received. No action is needed right now.', fr: 'Révision 2 reçue. Aucune action n’est requise.' }, date: '2026-11-14', accepted: false },
  { ...linkedClaims.august, status: { en: 'Accepted', fr: 'Acceptée' }, next: { en: 'Complete', fr: 'Terminée' }, note: { en: 'Back office accepted the revised claim.', fr: 'L’équipe de traitement a accepté la demande révisée.' }, date: '2026-11-10', accepted: true }
]
const forecastHistory = [
  {
    ...forecastRecords.draft,
    status: { en: 'Draft', fr: 'Brouillon' }, next: { en: 'Your organization has the next action', fr: 'Votre organisation doit agir' },
    note: { en: 'Continue preparing the saved monthly amounts.', fr: 'Poursuivez la préparation des montants mensuels enregistrés.' },
    date: '2026-11-14', accepted: false, draft: true
  },
  {
    ...forecastRecords.submitted,
    status: { en: 'Submitted', fr: 'Soumises' }, next: { en: 'Back office has the next action', fr: 'L’équipe de traitement doit agir' },
    note: { en: 'The submitted amounts are available for review.', fr: 'Les montants soumis sont disponibles pour consultation.' },
    date: '2026-11-09', accepted: false, draft: false
  }
]
const history = computed(() => forecasts.value
  ? forecastHistory.filter(item => !listRestricted.value || !item.draft).map(item => ({
      ...item,
      displayTitle: formatForecastTitle(item),
      metadata: `${c.value.updated} ${dates.value.format(new Date(item.date))}`,
      label: item.draft ? c.value.resumeForecast : c.value.view,
      to: forecastPath(item.draft ? 'resume-draft' : listContributor.value ? 'submitted-snapshot' : listRestricted.value ? 'viewer-snapshot' : 'receipt', { forecast: item.id })
    }))
  : claimHistory.map(item => ({
      ...item,
      draft: false,
      displayTitle: formatClaimTitle(item, locale.value),
      metadata: `${dates.value.format(new Date(item.period.start))} – ${dates.value.format(new Date(item.period.end))}`,
      label: c.value.view,
      to: claimPath(restricted.value ? 'viewer-progress' : item.accepted ? 'accepted' : 'reviewing', item.id)
    })))
const startPath = computed(() => forecasts.value
  ? forecastPath(listContributor.value ? 'contributor-forecast' : 'forecast')
  : claimPath(contributor.value ? 'contributor-new' : 'new-progress'))
const communicationContext = computed(() => ({
  from: 'communications',
  ...(restricted.value || contributor.value ? { access: state.value } : {})
}))
const revisionColumns = computed(() => [
  { field: 'submission', header: c.value.submission, rowHeader: true, slotted: true },
  { field: 'topic', header: c.value.topic },
  { field: 'status', header: c.value.status },
  { field: 'dateReturned', header: c.value.dateReturned }
])
const revisionEntries = computed(() => [
  { topic: c.value.claims, submission: claimTitle[locale.value], status: c.value.returned, dateReturned: dates.value.format(new Date('2026-11-18')), to: claimPath('returned', undefined, { from: 'revisions' }) },
  { topic: c.value.forecasts, submission: formatForecastTitle(forecastRecords.submitted), status: c.value.returned, dateReturned: dates.value.format(new Date('2026-11-18')), to: forecastPath('returned', { from: 'revisions', forecast: forecastRecords.submitted.id }) }
])
const dates = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeZone: 'UTC' }))
function matchesSearch(...values: string[]) {
  const query = tableSearch.value.trim().toLocaleLowerCase(locale.value)
  return values.some(value => value.toLocaleLowerCase(locale.value).includes(query))
}
const communicationColumns = computed(() => [
  { field: 'subject', header: c.value.subject, rowHeader: true, slotted: true },
  { field: 'topic', header: c.value.topic },
  { field: 'status', header: c.value.status },
  { field: 'lastMessage', header: c.value.lastMessage }
])
const communicationEntries = computed(() => {
  const claimPreview = restricted.value ? 'request-history' : contributor.value ? 'contributor-response' : 'respond'
  const forecastPreview = state.value === 'viewer' ? 'viewer-messages' : state.value === 'partial' || contributor.value ? 'contributor-response' : 'respond'
  return notifications.flatMap(item => {
    if (!item.destination) return []
    const replyDate = record.value?.id === notificationAgreement ? resolved.value[item.id] : undefined
    const updated = replyDate ?? item.date
    const isForecast = item.id === 'forecast'
    return [{
      id: item.id,
      topic: isForecast ? c.value.forecasts : c.value.claims,
      subject: item.message[locale.value],
      status: replyDate ? c.value.resolved : c.value.pending,
      lastMessage: dates.value.format(new Date(updated)),
      updated,
      resolved: Boolean(replyDate),
      to: isForecast
        ? forecastPath(forecastPreview, communicationContext.value)
        : claimPath(claimPreview, item.id, communicationContext.value)
    }]
  })
    .sort((a, b) => Number(a.resolved) - Number(b.resolved) || b.updated.localeCompare(a.updated))
})
function matchesFacets(topic: string, status: string, date: string) {
  return (!filters.value.topic || filters.value.topic === topic)
    && (!filters.value.status || filters.value.status === status)
    && (!filters.value.date || filters.value.date === date)
}
const communicationRows = computed(() => communicationEntries.value.filter(item =>
  matchesFacets(item.topic, item.status, item.lastMessage)
  && matchesSearch(item.topic, item.subject, item.status, item.lastMessage, item.updated.slice(0, 10))
))
const revisionRows = computed(() => revisionEntries.value.filter(item =>
  matchesFacets(item.topic, item.status, item.dateReturned)
  && matchesSearch(item.topic, item.submission, item.status, item.dateReturned)
))
const filterOptions = computed(() => {
  const rows = communications.value ? communicationEntries.value.map(item => ({ ...item, date: item.lastMessage }))
    : revisionEntries.value.map(item => ({ ...item, date: item.dateReturned }))
  return [
    { key: 'topic', label: c.value.topic, values: [...new Set(rows.map(item => item.topic))] },
    { key: 'status', label: c.value.status, values: [...new Set(rows.map(item => item.status))] },
    { key: 'date', label: communications.value ? c.value.lastMessage : c.value.dateReturned, values: [...new Set(rows.map(item => item.date))] }
  ] as const
})
const heading = computed(() => state.value === 'inaccessible' ? c.value.inaccessible : record.value?.title[locale.value])
useHead(() => ({ title: heading.value ?? c.value.agreements }))

function forecastPath(preview: string, query: Record<string, string> = {}) {
  return portalPath(`/agreements/${record.value?.id}/forecasts`, { ...query, preview })
}

function claimPath(preview: string, claim?: string, query: Record<string, string> = {}) {
  return portalPath(`/agreements/${record.value?.id}/claims`, { ...query, preview, ...(claim ? { claim } : {}) })
}

</script>

<template>
  <template v-if="record">
    <template v-if="state === 'inaccessible'">
      <DemoPageHeading :title="c.inaccessible" />
      <gcds-notice :lang="locale" notice-role="danger" notice-title-tag="h2" :notice-title="c.inaccessibleTitle">
        <gcds-text margin-bottom="0">{{ c.inaccessibleHint }}</gcds-text>
      </gcds-notice>
    </template>

    <template v-else>
      <div class="agreement-workspace">
        <div class="workspace-heading">
          <DemoPageHeading :title="record.title[locale]" />
          <gcds-text size="small" text-role="secondary">{{ record.reference }}</gcds-text>
        </div>
        <PortalAgreementWorkNav class="workspace-navigation" :label="c.workspace" :items="workLinks" />
        <div class="workspace-body">
          <section v-if="profile" class="workspace-content">
            <gcds-heading tag="h2" margin-top="0">{{ c.agreementProfile }}</gcds-heading>
            <gcds-text>{{ record.description[locale] }}</gcds-text>
            <gcds-heading tag="h3" margin-top="0">{{ c.breakdown }}</gcds-heading>
            <gcds-text size="small">{{ c.cad }}</gcds-text>
            <gcds-table :lang="locale" :columns.prop="columns" :data.prop="finances" />
          </section>

          <section v-else-if="communications" class="workspace-content">
            <gcds-heading tag="h2" margin-top="0">Communications</gcds-heading>
            <form class="table-search" role="search" @submit.prevent>
              <gcds-input input-id="communications-search" name="communications-search" validate-on="other"
                :label="c.searchMessages" :lang="locale" :value="tableSearch" @gcdsInput="tableSearch = $event.detail" />
            </form>
            <PortalColumnFilters v-model="filters" :options="filterOptions" :lang="locale" />
            <gcds-table v-if="communicationRows.length" :lang="locale" :columns.prop="communicationColumns"
              :data.prop="communicationRows.map(({ topic, subject, status, lastMessage }) => ({ topic, subject, status, lastMessage }))">
              <NuxtLink v-for="(thread, index) in communicationRows" :key="thread.id" :slot="`cell-${index}-subject`" :to="thread.to">{{ thread.subject }}</NuxtLink>
            </gcds-table>
            <p v-else role="status">{{ c.noRecords }}</p>
          </section>

          <section v-else-if="revisions" class="workspace-content">
            <gcds-heading tag="h2" margin-top="0">{{ c.revisions }}</gcds-heading>
            <gcds-text v-if="restricted || contributor">{{ c.revisionAccess }}</gcds-text>
            <template v-else>
              <form class="table-search" role="search" @submit.prevent>
                <gcds-input input-id="revision-search" name="revision-search" validate-on="other"
                  :label="c.searchRevisions" :lang="locale" :value="tableSearch" @gcdsInput="tableSearch = $event.detail" />
              </form>
              <PortalColumnFilters v-model="filters" :options="filterOptions" :lang="locale" />
              <gcds-table v-if="revisionRows.length" :lang="locale" :columns.prop="revisionColumns"
                :data.prop="revisionRows.map(({ topic, submission, status, dateReturned }) => ({ topic, submission, status, dateReturned }))">
                <NuxtLink v-for="(revision, index) in revisionRows" :key="revision.topic" :slot="`cell-${index}-submission`" :to="revision.to">{{ revision.submission }}</NuxtLink>
              </gcds-table>
              <p v-else role="status">{{ c.noRecords }}</p>
            </template>
          </section>

          <section v-else class="workspace-content">
            <gcds-heading tag="h2" margin-top="0">{{ forecasts ? c.forecasts : c.claims }}</gcds-heading>
            <div v-if="listRestricted || listContributor" class="agreement-panel access-panel">
              <strong>{{ !forecasts && state === 'partial' ? c.partial : listContributor ? c.contributor : c.viewer }}</strong>
              <p>{{ forecasts ? (listContributor ? c.forecastContributor : c.forecastViewer) : state === 'partial' ? c.partialHint : contributor ? c.contributorHint : c.viewerHint }}</p>
            </div>
            <div v-if="!listRestricted" class="agreement-panel">
              <gcds-heading tag="h3" margin-bottom="100" margin-top="0">{{ forecasts ? c.newForecast : c.newClaim }}</gcds-heading>
              <gcds-text size="small" margin-bottom="100">{{ forecasts ? c.forecastHint : c.newHint }}</gcds-text>
              <NuxtLink v-slot="{ href, navigate }" :to="startPath" custom>
                <gcds-button size="small" type="link" :href="href" @click="navigate">{{ forecasts ? c.startForecast : c.start }}</gcds-button>
              </NuxtLink>
            </div>
            <gcds-heading tag="h3" margin-top="0">{{ forecasts ? c.forecastHistory : c.history }}</gcds-heading>
            <gcds-notice v-if="!forecasts && state === 'no-claims'" :lang="locale" notice-role="info" notice-title-tag="h4" :notice-title="c.empty">
              <gcds-text margin-bottom="0">{{ c.emptyHint }}</gcds-text>
            </gcds-notice>
            <template v-else>
              <PortalAgreementRecord
                v-for="item in history"
                :key="item.id"
                :title="item.displayTitle"
                :status="item.status[locale]"
                :accepted="item.accepted"
                :draft="item.draft"
                :next="item.next[locale]"
                :note="item.note[locale]"
                :metadata="item.metadata"
                :view-label="item.label"
                :to="item.to"
              />
            </template>
          </section>
        </div>
      </div>

    </template>
  </template>
</template>

<style scoped>
.agreement-workspace {
  display: grid;
  grid-template-columns: minmax(11rem, 23.2%) minmax(0, 1fr);
  column-gap: 2.25rem;
  row-gap: var(--gcds-spacing-300);
}
@media (width >= 48em) {
  .workspace-heading { grid-area: 1 / 2; }
  .workspace-navigation { grid-area: 1 / 1 / span 2; }
  .workspace-body { grid-area: 2 / 2; }
}
.workspace-heading, .workspace-body { min-width: 0; }
.workspace-content {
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
.table-search { max-width: 32rem; margin-block: var(--gcds-spacing-200); }
.access-panel p { font: var(--gcds-font-text-small); }
@media (width < 48em) { .agreement-workspace { grid-template-columns: minmax(0, 1fr); } }
</style>

<script setup lang="ts">
import { agreements } from '~/fixtures/agreements'
import { agreementDetailPreview } from '~/preview/agreement'
import { agreementPreview } from '~/preview/agreements'
import { claimPreview } from '~/preview/claim'
import { forecastPreview } from '~/preview/forecast'
import { applicationListPreview, applicationPreview, opportunityListPreview, opportunityPreview } from '~/preview/funding'

const openOpportunity = '/funding/inclusive-communities'
const closedOpportunity = '/funding/community-innovation'
const applicationPath = `${openOpportunity}/apply`
const fundingStates = [
  { path: '/funding', options: opportunityListPreview },
  { path: openOpportunity, options: opportunityPreview.filter(option => option.id !== 'closed-no-application') },
  { path: closedOpportunity, options: opportunityPreview.filter(option => option.id === 'closed-no-application') },
  { path: '/funding/applications', options: applicationListPreview },
  { path: applicationPath, options: applicationPreview.filter(option => option.id !== 'closed-draft') },
  { path: `${closedOpportunity}/apply`, options: applicationPreview.filter(option => option.id === 'closed-draft') }
]

const route = useRoute()
const { locale, portalPath } = usePortalLocale()
const agreement = computed(() => agreements.find(item => item.id === route.query.agreement) ?? agreements[0])
const base = computed(() => `/agreements/${agreement.value?.id}`)
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }
const title = computed(() => t('Portal journey map', 'Carte du parcours du portail'))
useHead(() => ({ title: title.value }))
const entry = computed(() => [
  { label: t('Sign in', 'Connexion'), path: '/' },
  { label: t('Home', 'Accueil'), path: '/home' },
  { label: t('Agreements', 'Ententes'), path: '/agreements' },
  { label: agreement.value?.title[locale.value] ?? '', path: base.value }
])
const branches = computed(() => [
  {
    label: t('Claims', 'Demandes de remboursement'), path: `${base.value}/claims`, options: claimPreview,
    list: { section: 'claims', label: t('View claims list', 'Voir la liste des demandes') },
    nodes: [
      ['new-progress', t('Start a claim', 'Commencer une demande')],
      ['expenses', t('Enter expenses', 'Saisir les dépenses')],
      ['review', t('Review and submit', 'Vérifier et soumettre')],
      ['receipt', t('Read the receipt', 'Consulter le reçu')]
    ] as const,
    variations: ['expense-corrections', 'viewer-progress', 'respond', 'withdraw-confirmation', 'returned', 'compare']
  },
  {
    label: t('Forecasts', 'Prévisions'), path: `${base.value}/forecasts`, options: forecastPreview,
    list: { section: 'forecasts', label: t('View forecasts list', 'Voir la liste des prévisions') },
    nodes: [
      ['forecast', t('Enter forecast amounts', 'Saisir les montants prévus')],
      ['project-details', t('Add project details', 'Ajouter les détails du projet')],
      ['review', t('Review and submit', 'Vérifier et soumettre')],
      ['receipt', t('Read the receipt', 'Consulter le reçu')]
    ] as const,
    variations: ['amount-corrections', 'resume-draft', 'respond', 'withdraw-confirmation', 'returned', 'compare']
  }
])
</script>

<template>
  <div class="journey">
    <PortalPageHeading :title="title" />
    <nav :aria-label="title">
      <div class="journey-agreements">
        <span>{{ t('Example agreement', 'Entente de démonstration') }}</span>
        <NuxtLink v-for="item in agreements" :key="item.id" :to="portalPath('/preview/journey', { agreement: item.id })" :aria-current="agreement?.id === item.id ? 'true' : undefined">{{ item.title[locale] }}</NuxtLink>
      </div>
      <ol class="journey-entry">
        <li v-for="node in entry" :key="node.path"><NuxtLink :to="portalPath(node.path)">{{ node.label }}</NuxtLink></li>
      </ol>
      <div class="journey-branches">
        <section class="journey-branch">
          <h2>{{ t('People and Profile', 'Personnes et profil') }}</h2>
          <ul class="journey-variations">
            <li><NuxtLink :to="portalPath('/people-and-profile')">{{ t('Profile', 'Profil') }}</NuxtLink></li>
            <li><NuxtLink :to="portalPath('/people-and-profile', { section: 'people', agreement: agreement?.id ?? '' })">{{ t('View people', 'Voir les personnes') }}</NuxtLink></li>
            <li><NuxtLink :to="portalPath('/people-and-profile', { section: 'people', person: 'person-sam', agreement: agreement?.id ?? '' })">{{ t('Edit permissions as the demo owner', 'Modifier les permissions comme propriétaire fictif') }}</NuxtLink></li>
            <li><NuxtLink :to="portalPath('/people-and-profile', { section: 'invitations' })">{{ t('Invitations', 'Invitations') }}</NuxtLink></li>
            <li><NuxtLink :to="portalPath('/people-and-profile', { section: 'ownership' })">{{ t('Transfer ownership', 'Transférer la propriété') }}</NuxtLink></li>
          </ul>
        </section>
        <section class="journey-branch">
          <h2>{{ t('Other', 'Autres') }}</h2>
          <ul class="journey-variations">
            <li><NuxtLink :to="portalPath('/notifications')">Notifications</NuxtLink></li>
          </ul>
        </section>
        <section v-for="branch in branches" :key="branch.path" class="journey-branch">
          <h2>{{ branch.label }}</h2>
          <ol class="journey-chain">
            <li><NuxtLink :to="portalPath(base, { section: branch.list.section })">{{ branch.list.label }}</NuxtLink></li>
            <li v-for="[id, label] in branch.nodes" :key="id"><NuxtLink :to="portalPath(branch.path, { preview: id })">{{ label }}</NuxtLink></li>
          </ol>
          <h3>{{ t('Other paths', 'Autres parcours') }}</h3>
          <ul class="journey-variations">
            <li v-for="option in branch.options.filter(option => branch.variations.includes(option.id))" :key="option.id">
              <NuxtLink :to="portalPath(branch.path, { preview: option.id })">{{ option.label[locale] }}</NuxtLink>
            </li>
          </ul>
          <details class="journey-index">
            <summary>{{ t('All preview states', 'Tous les états de l’aperçu') }}</summary>
            <ul>
              <li v-for="option in branch.options" :key="option.id"><NuxtLink :to="portalPath(branch.path, { preview: option.id })">{{ option.label[locale] }}</NuxtLink></li>
            </ul>
          </details>
        </section>
      </div>
      <section class="journey-branch funding-journey">
        <h2>{{ t('Funding', 'Financement') }}</h2>
        <div class="funding-journey-paths">
          <div>
            <h3>{{ t('Find an opportunity', 'Trouver une occasion') }}</h3>
            <ol class="journey-chain">
              <li><NuxtLink :to="portalPath('/funding')">{{ t('Browse funding opportunities', 'Parcourir les occasions de financement') }}</NuxtLink></li>
              <li><NuxtLink :to="portalPath(openOpportunity)">{{ t('View opportunity details', 'Consulter les détails de l’occasion') }}</NuxtLink></li>
              <li><NuxtLink :to="portalPath(openOpportunity, { section: 'eligibility' })">{{ t('Check eligibility', 'Vérifier l’admissibilité') }}</NuxtLink></li>
            </ol>
          </div>
          <div>
            <h3>{{ t('Apply for funding', 'Demander du financement') }}</h3>
            <ol class="journey-chain">
              <li><NuxtLink :to="portalPath(applicationPath, { preview: 'start' })">{{ t('Start a new application', 'Commencer une demande') }}</NuxtLink></li>
              <li><NuxtLink :to="portalPath(applicationPath, { preview: 'draft' })">{{ t('Resume a saved draft', 'Reprendre un brouillon') }}</NuxtLink></li>
              <li><NuxtLink :to="portalPath(applicationPath, { preview: 'review' })">{{ t('Review and submit', 'Vérifier et soumettre') }}</NuxtLink></li>
              <li><NuxtLink :to="portalPath(applicationPath, { preview: 'receipt' })">{{ t('Read the receipt', 'Consulter le reçu') }}</NuxtLink></li>
            </ol>
          </div>
          <div>
            <h3>{{ t('Return to an application', 'Retourner à une demande') }}</h3>
            <ol class="journey-chain">
              <li><NuxtLink :to="portalPath('/funding/applications')">{{ t('View your applications', 'Voir vos demandes') }}</NuxtLink></li>
              <li><NuxtLink :to="portalPath('/funding/digital-access/apply')">{{ t('Open an existing draft', 'Ouvrir un brouillon existant') }}</NuxtLink></li>
              <li><NuxtLink :to="portalPath(`${closedOpportunity}/apply`)">{{ t('View a submission after closing', 'Consulter une demande après la clôture') }}</NuxtLink></li>
            </ol>
          </div>
        </div>
        <details class="journey-index">
          <summary>{{ t('All funding preview states', 'Tous les états de l’aperçu du financement') }}</summary>
          <ul>
            <template v-for="group in fundingStates" :key="group.path">
              <li v-for="option in group.options" :key="option.id"><NuxtLink :to="portalPath(group.path, { preview: option.id })">{{ option.label[locale] }}</NuxtLink></li>
            </template>
          </ul>
        </details>
      </section>
      <section class="journey-branch journey-destinations">
        <h2>{{ t('More from this agreement', 'Autres sections de cette entente') }}</h2>
        <ul class="journey-variations">
          <li><NuxtLink :to="portalPath(base, { section: 'profile' })">{{ t('Agreement profile', 'Profil de l’entente') }}</NuxtLink></li>
          <li><NuxtLink :to="portalPath(base, { section: 'communications' })">Communications</NuxtLink></li>
          <li><NuxtLink :to="portalPath(base, { section: 'revisions' })">{{ t('Revisions', 'Révisions') }}</NuxtLink></li>
        </ul>
      </section>
      <details class="journey-index">
        <summary>{{ t('Agreements and agreement preview states', 'États des ententes et de l’entente sélectionnée') }}</summary>
        <ul>
          <li v-for="option in agreementPreview" :key="option.id"><NuxtLink :to="portalPath('/agreements', { preview: option.id })">{{ option.label[locale] }}</NuxtLink></li>
          <li v-for="option in agreementDetailPreview" :key="option.id"><NuxtLink :to="portalPath(base, { preview: option.id })">{{ option.label[locale] }}</NuxtLink></li>
        </ul>
      </details>
    </nav>
  </div>
</template>

<style scoped>
.journey { --connector: #607895; }
.journey-agreements { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; margin-block: 1rem 2rem; }
.journey-agreements [aria-current] { font-weight: 700; }
.journey-entry, .journey-chain { list-style: none; padding: 0; margin: 0; display: grid; gap: 1.5rem; }
.journey-entry { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.journey-entry li, .journey-chain li { position: relative; }
.journey-entry li + li::before, .journey-chain li + li::before { content: ''; position: absolute; background: var(--connector); }
.journey-entry li + li::before { width: 1.5rem; height: 2px; inset-inline-start: -1.5rem; top: 50%; }
.journey-chain li + li::before { width: 2px; height: 1.5rem; inset-block-start: -1.5rem; inset-inline-start: 50%; }
.journey-entry a, .journey-chain a { display: grid; place-items: center; height: 100%; min-height: 3rem; padding: .65rem; text-align: center; border: 1px solid #97a9bc; background: #fff; border-radius: .25rem; font-weight: 700; }
.journey-entry a:hover, .journey-chain a:hover { background: #e9f1fa; }
.journey-branches { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.5rem; margin-block: 2rem 1rem; position: relative; }
.journey-branches::before, .journey-branches::after {
  content: ''; position: absolute; top: -1rem; height: 2px;
  width: calc((100% + 1.5rem) / 4); background: var(--connector);
}
.journey-branches::before { inset-inline-start: calc((100% - 4.5rem) / 8); }
.journey-branches::after { inset-inline-end: calc((100% - 4.5rem) / 8); }
.journey-branches > .journey-branch::before { content: ''; position: absolute; inset: -1rem auto auto 50%; width: 2px; height: 1rem; background: var(--connector); }
.journey-entry li:nth-child(2)::after, .journey-entry li:last-child::after { content: ''; position: absolute; top: 100%; inset-inline-start: 50%; height: 1rem; width: 2px; background: var(--connector); }
.journey-branch { position: relative; background: #eef2f7; padding: 1rem; border-top: 3px solid #26374a; }
.funding-journey { margin-block: 1rem; }
.funding-journey-paths { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.5rem; }
.funding-journey-paths h3 { margin-block-start: 0; }
.journey-destinations { margin-block: 1rem; }
.journey-branch h2 { margin: 0 0 1rem; font: var(--gcds-heading-h4-desktop); }
.journey-branch h3 { margin: 1rem 0 .5rem; font: var(--gcds-heading-h6-desktop); }
.journey-variations, .journey-index ul { margin: 0; padding-inline-start: 1.35rem; }
.journey-variations a, .journey-index a { display: inline-block; padding-block: .35rem; }
.journey-index { margin-top: 1rem; }
.journey-index summary { cursor: pointer; font-weight: 700; padding-block: .5rem; }
@media (width < 64rem) {
  .journey-branches { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .journey-branches::before, .journey-branches::after, .journey-branches > .journey-branch::before, .journey-entry li::after { display: none; }
}
@media (width < 42rem) {
  .journey-entry, .journey-branches, .funding-journey-paths { grid-template-columns: minmax(0, 1fr); }
  .journey-entry li + li::before { width: 2px; height: 1.5rem; top: -1.5rem; inset-inline-start: 50%; }
}
</style>

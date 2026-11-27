<script setup lang="ts">
import { claimTitle, homeClaimRecords as records } from '~/preview/claim'
const { locale, portalPath } = usePortalLocale()
const copy = computed(() => locale.value === 'fr' ? {
  title: 'Accueil',
  tasks: 'Que souhaitez-vous faire?',
  agreements: 'Ententes',
  agreementsHint: 'Formulaires et soumissions par sujet.',
  funding: 'Financement',
  fundingHint: 'Occasions de financement et historique des demandes.',
  profile: 'Profil et personnes',
  profileHint: 'Gérez votre profil et les personnes de votre organisation.',
  action: 'Action requise',
  drafts: 'Reprendre un brouillon',
  activity: 'Activité récente',
  context: 'Liens communautaires · Exécution du projet',
  requested: 'Renseignements demandés',
  draft: 'Brouillon',
  submitted: 'Soumis',
  note: 'Veuillez préciser comment les coûts d’animation des ateliers ont été calculés.',
  updated: 'Mis à jour le',
  unsaved: 'Pas encore enregistré',
  recordId: 'Identifiant du dossier'
} : {
  title: 'Home',
  tasks: 'What would you like to do?',
  agreements: 'Agreements',
  agreementsHint: 'Forms and submissions by subject.',
  funding: 'Funding',
  fundingHint: 'Opportunities and application history.',
  profile: 'Profile and people',
  profileHint: 'Manage your profile and people.',
  action: 'Action needed',
  drafts: 'Continue a draft',
  activity: 'Recent activity',
  context: 'Community connections · Project delivery',
  requested: 'Information requested',
  draft: 'Draft',
  submitted: 'Submitted',
  note: 'Please clarify how workshop facilitator costs were calculated.',
  updated: 'Updated',
  unsaved: 'Not saved yet',
  recordId: 'Record ID'
})

function claimPath(record: { id: string; preview: string }) {
  return portalPath('/agreements/community-connections/claims', { claim: record.id, preview: record.preview })
}
const dates = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', {
  dateStyle: 'long',
  timeZone: 'UTC'
}))

function recordMetadata(record: { id: string; date?: string }) {
  const update = record.date
    ? `${copy.value.updated} ${dates.value.format(new Date(record.date))}`
    : copy.value.unsaved
  return `${update} · ${copy.value.recordId}: ${record.id}`
}

useHead(() => ({ title: copy.value.title }))
</script>

<template>
  <PortalPageHeading :title="copy.title" />

  <section class="home-section">
    <gcds-heading tag="h2">{{ copy.tasks }}</gcds-heading>
    <div class="task-panel">
      <div>
        <NuxtLink class="task-title" :to="portalPath('/agreements')">{{ copy.agreements }}</NuxtLink>
        <gcds-text margin-bottom="0" size="small">{{ copy.agreementsHint }}</gcds-text>
      </div>
      <div>
        <strong class="task-title">{{ copy.funding }}</strong>
        <gcds-text margin-bottom="0" size="small">{{ copy.fundingHint }}</gcds-text>
      </div>
      <div>
        <strong class="task-title">{{ copy.profile }}</strong>
        <gcds-text margin-bottom="0" size="small">{{ copy.profileHint }}</gcds-text>
      </div>
    </div>
  </section>

  <section class="home-section">
    <gcds-heading tag="h2">{{ copy.action }}</gcds-heading>
    <PortalHomeRecord
      :title="claimTitle[locale]"
      :context="copy.context"
      :status="{ label: copy.requested, tone: 'attention' }"
      :metadata="recordMetadata(records.request)"
      :to="claimPath(records.request)"
      :note="copy.note"
    />
  </section>

  <div class="home-columns">
    <section>
      <gcds-heading tag="h2">{{ copy.drafts }}</gcds-heading>
      <PortalHomeRecord
        :title="claimTitle[locale]"
        :context="copy.context"
        :status="{ label: copy.draft, tone: 'draft' }"
        :metadata="recordMetadata(records.draft)"
        :to="claimPath(records.draft)"
      />
    </section>
    <section>
      <gcds-heading tag="h2">{{ copy.activity }}</gcds-heading>
      <PortalHomeRecord
        :title="claimTitle[locale]"
        :context="copy.context"
        :status="{ label: copy.submitted, tone: 'submitted' }"
        :metadata="recordMetadata(records.submitted)"
        :to="claimPath(records.submitted)"
      />
    </section>
  </div>
</template>

<style scoped>
.home-section { margin-block: var(--gcds-spacing-400); }

.task-panel {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: var(--gcds-spacing-300);
  padding: var(--gcds-spacing-300);
  border-top: 3px solid #26374a;
  background: var(--gcds-bg-light);
}

.task-title {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-weight: 700;
}

.home-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: var(--gcds-spacing-400);
}
</style>

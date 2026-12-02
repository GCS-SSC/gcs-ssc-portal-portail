<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { claimTitle, homeClaimRecords as records } from '~/preview/claim'
const { locale, portalPath } = usePortalLocale()
const copy = computed(() => locale.value === 'fr' ? {
  title: 'Accueil',
  tasks: 'Que souhaitez-vous faire?',
  agreements: 'Ententes',
  agreementsHint: 'Formulaires et soumissions par sujet.',
  funding: 'Financement',
  fundingHint: 'Occasions de financement et historique des demandes.',
  profile: 'Personnes et profil',
  profileHint: 'Gérez votre profil et les personnes de votre organisation.',
  drafts: 'Reprendre un brouillon',
  activity: 'Activité récente',
  context: 'Liens communautaires · Exécution du projet',
  draft: 'Brouillon',
  submitted: 'Soumis',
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
  profile: 'People and profile',
  profileHint: 'Manage your profile and people.',
  drafts: 'Continue a draft',
  activity: 'Recent activity',
  context: 'Community connections · Project delivery',
  draft: 'Draft',
  submitted: 'Submitted',
  updated: 'Updated',
  unsaved: 'Not saved yet',
  recordId: 'Record ID'
})

function claimPath(record: { id: string; preview: string }) {
  return portalPath('/agreements/101/claims', { claim: record.id, preview: record.preview })
}
const dates = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', {
  dateStyle: 'long',
  timeZone: 'UTC'
}))

function recordMetadata(record: { id: string; date?: string }) {
  const update = record.date
    ? `${copy.value.updated} ${dates.value.format(new Date(record.date))}`
    : copy.value.unsaved
  return `${update} · ${copy.value.recordId}: ${displayRecordId('claim', record.id)}`
}

useHead(() => ({ title: copy.value.title }))
</script>

<template>
  <DemoPageHeading :title="copy.title" />

  <section class="home-section">
    <gcds-heading tag="h2">{{ copy.tasks }}</gcds-heading>
    <DemoTaskPanel>
      <DemoTaskLink :to="portalPath('/agreements')" :title="copy.agreements" :description="copy.agreementsHint" />
      <DemoTaskLink :to="portalPath('/funding')" :title="copy.funding" :description="copy.fundingHint" />
      <DemoTaskLink :to="portalPath('/people-and-profile')" :title="copy.profile" :description="copy.profileHint" />
    </DemoTaskPanel>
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

.home-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: var(--gcds-spacing-400);
}
</style>

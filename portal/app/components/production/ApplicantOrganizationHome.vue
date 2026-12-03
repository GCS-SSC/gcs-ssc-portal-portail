<script setup lang="ts">
import type { ApplicantOrganization } from '~/domain/applicant-organization'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{ organization: ApplicantOrganization }>()
const { t, portalPath } = usePortalLocale()
const query = { organization: props.organization.id }
const { items, status, load, submittedLabel } = useApplicantActivity(props.organization.id)
const drafts = computed(() => items.value.filter(item => item.state === 'draft').slice(0, 3))
const recent = computed(() => items.value.filter(item => item.state !== 'draft').slice(0, 3))
</script>

<template>
  <DemoPageHeading :title="t('Home', 'Accueil')" />
  <slot />
  <section class="home-section">
    <gcds-heading tag="h2">{{ t('What would you like to do?', 'Que souhaitez-vous faire?') }}</gcds-heading>
    <DemoTaskPanel>
      <DemoTaskLink :to="portalPath('/agreements', query)" :title="t('Agreements', 'Ententes')"
        :description="t('Forms and submissions by subject.', 'Formulaires et soumissions par sujet.')" />
      <DemoTaskLink :to="portalPath('/funding', query)" :title="t('Funding', 'Financement')"
        :description="t('Opportunities and application history.', 'Occasions de financement et historique des demandes.')" />
      <DemoTaskLink :to="portalPath('/people-and-profile', query)" :title="t('People and profile', 'Personnes et profil')"
        :description="t('Manage your profile and people.', 'Gérez votre profil et les personnes de votre organisation.')" />
    </DemoTaskPanel>
  </section>
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <div v-else class="home-columns">
    <section>
      <gcds-heading tag="h2">{{ t('Continue a draft', 'Reprendre un brouillon') }}</gcds-heading>
      <p v-if="!drafts.length">{{ t('There are no saved drafts.', 'Aucun brouillon n’est enregistré.') }}</p>
      <PortalHomeRecord v-for="item in drafts" :key="item.id" :title="item.titleText" :context="item.contextText"
        :status="{ label: item.statusText, tone: 'draft' }" :metadata="item.reference" :to="item.to" />
    </section>
    <section>
      <gcds-heading tag="h2">{{ t('Recent activity', 'Activité récente') }}</gcds-heading>
      <p v-if="!recent.length">{{ t('There are no submitted records.', 'Aucun dossier n’a été soumis.') }}</p>
      <PortalHomeRecord v-for="item in recent" :key="item.id" :title="item.titleText" :context="item.contextText"
        :status="{ label: item.statusText, tone: 'submitted' }"
        :metadata="`${submittedLabel} ${item.date} · ${item.reference}`" :to="item.to" />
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

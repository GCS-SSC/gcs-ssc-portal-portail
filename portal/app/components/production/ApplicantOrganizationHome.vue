<script setup lang="ts">
import type { ApplicantOrganization } from '~/domain/applicant-organization'

defineProps<{ organization: ApplicantOrganization }>()
const { t, portalPath } = usePortalLocale()
</script>

<template>
  <DemoPageHeading :title="t('Home', 'Accueil')" :description="organization.name" />
  <ul class="applicant-links">
    <li><NuxtLink :to="portalPath('/agreements', { organization: organization.id })">{{ t('Agreements', 'Ententes') }}</NuxtLink></li>
    <li><NuxtLink :to="portalPath('/notifications', { organization: organization.id })">{{ t('Notifications', 'Notifications') }}</NuxtLink></li>
    <li><NuxtLink :to="portalPath('/funding', { organization: organization.id })">{{ t('Funding opportunities', 'Occasions de financement') }}</NuxtLink></li>
    <li><NuxtLink :to="portalPath('/people-and-profile', { organization: organization.id })">{{ t('People and profile', 'Personnes et profil') }}</NuxtLink></li>
  </ul>
</template>

<style scoped>
.applicant-links { display: grid; gap: var(--gcds-spacing-150); margin-block: var(--gcds-spacing-300); }
</style>

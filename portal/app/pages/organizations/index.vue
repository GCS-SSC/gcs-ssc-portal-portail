<script setup lang="ts">
const portal = usePortal()
const { locale, localize, localePath } = useLocale()
const text = (en: string, fr: string) => locale.value === 'fr' ? fr : en
async function select(id: string) { if (portal.switchOrganization(id)) await navigateTo(localePath(`/home?organization=${id}`)) }
</script>
<template>
  <div>
    <h1 class="page-heading">{{ text('Your organizations', 'Vos organisations') }}</h1>
    <p class="page-intro">{{ text('Work with one organization at a time. Access and submissions stay with their organization.', 'Travaillez avec une organisation à la fois. Les accès et les soumissions restent liés à leur organisation.') }}</p>
    <div v-if="portal.organizations.value.length" class="record-list">
      <section v-for="organization in portal.organizations.value" :key="organization.id" class="record-row">
        <h2>{{ localize(organization.name) }}</h2>
        <p class="metadata">{{ organization.registrationNumber }}</p>
        <div class="form-actions"><gcds-button button-role="secondary" @gcdsClick="select(organization.id)">{{ text('Open organization', 'Ouvrir l’organisation') }}</gcds-button><NuxtLink :to="localePath(`/organizations/${organization.id}/settings`)">{{ text('Profile and people', 'Profil et personnes') }}</NuxtLink></div>
      </section>
    </div>
    <p v-else class="empty-state">{{ text('You do not belong to an organization yet.', 'Vous n’appartenez pas encore à une organisation.') }}</p>
    <p><NuxtLink :to="localePath('/organizations/new')">{{ text('Create an organization', 'Créer une organisation') }}</NuxtLink></p>
  </div>
</template>

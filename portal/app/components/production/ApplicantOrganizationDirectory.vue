<script setup lang="ts">
import type { ApplicantOrganization } from '~/domain/applicant-organization'

defineProps<{ organizations: ApplicantOrganization[] }>()

const { t, portalPath } = usePortalLocale()
</script>

<template>
  <div class="directory-heading">
    <div>
      <DemoPageHeading :title="t('Your organizations', 'Vos organisations')"
        :description="t('Choose an organization to access its services and manage its people.', 'Choisissez une organisation pour accéder à ses services et gérer ses membres.')" />
    </div>
    <NuxtLink v-slot="{ href, navigate }" :to="portalPath('/home', { create: '1' })" custom>
      <gcds-button type="link" :href="href" @click="navigate">
        {{ t('Create an organization', 'Créer une organisation') }} <span aria-hidden="true">+</span>
      </gcds-button>
    </NuxtLink>
  </div>

  <gcds-text v-if="!organizations.length">
    {{ t('You do not belong to any organizations yet.', 'Vous ne faites encore partie d’aucune organisation.') }}
  </gcds-text>
  <ul v-else class="organization-list" role="list">
    <li v-for="organization in organizations" :key="organization.id" class="organization-panel">
      <div>
        <gcds-heading tag="h2" margin-top="0">{{ organization.name }}</gcds-heading>
        <gcds-text size="small" text-role="secondary" margin-bottom="100">
          {{ organization.role === 'owner' ? t('Owner', 'Propriétaire') : t('Member', 'Membre') }}
        </gcds-text>
        <NuxtLink :to="portalPath('/people-and-profile', { organization: organization.id })">
          {{ organization.role === 'owner' ? t('Manage organization', 'Gérer l’organisation') : t('View people and profile', 'Voir les personnes et le profil') }}
          <span class="organization-link-context"> — {{ organization.name }}</span>
        </NuxtLink>
      </div>
      <NuxtLink v-slot="{ href, navigate }" :to="portalPath('/organization-overview', { organization: organization.id })" custom>
        <gcds-button type="link" button-role="secondary" :href="href" @click="navigate">
          {{ t('Open organization', 'Ouvrir l’organisation') }}<span class="organization-link-context"> — {{ organization.name }}</span>
        </gcds-button>
      </NuxtLink>
    </li>
  </ul>
</template>

<style scoped>
.directory-heading,
.organization-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--gcds-spacing-200);
}
.directory-heading { margin-block-end: var(--gcds-spacing-300); }
.organization-list {
  display: grid;
  gap: var(--gcds-spacing-300);
  list-style: none;
  margin: 0;
  padding: 0;
}
.organization-panel {
  padding: var(--gcds-spacing-300);
  border: var(--gcds-border-width-sm) solid var(--gcds-border-default);
  border-radius: var(--gcds-border-radius-md);
  background: var(--gcds-bg-white);
  overflow-wrap: anywhere;
}
.organization-panel > div { min-inline-size: 0; }
.organization-panel gcds-heading {
  --gcds-heading-h2-desktop: var(--gcds-font-h4);
  --gcds-heading-h2-mobile: var(--gcds-font-h4-mobile);
}
.organization-link-context {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
@media (width < 48em) {
  .organization-panel { padding: var(--gcds-spacing-200); }
}
</style>

<script setup lang="ts">
import type { Organization } from '~/domain/models'
const portal = usePortal()
const { locale, localePath } = useLocale()
const text = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const failed = ref(false)
async function create(profile: Pick<Organization, 'name' | 'registrationNumber' | 'address'>) {
  const organization = portal.createOrganization(profile)
  failed.value = !organization
  if (organization) await navigateTo(localePath(`/organizations/${organization.id}/settings`))
}
</script>
<template>
  <div>
    <h1 class="page-heading">{{ text('Create an organization', 'Créer une organisation') }}</h1>
    <p class="page-intro">{{ text('Create a fictional organization in this browser. As its owner, you can manage people and assign explicit business permissions, including your own.', 'Créez une organisation fictive dans ce navigateur. À titre de propriétaire, vous pouvez gérer les personnes et attribuer des permissions métier explicites, y compris les vôtres.') }}</p>
    <template v-if="portal.person.value">
      <gcds-error-message v-if="failed" message-id="organization-create-error" :lang="locale" role="alert">{{ text('Unable to create the organization. Check the profile and try again.', 'Impossible de créer l’organisation. Vérifiez le profil et réessayez.') }}</gcds-error-message>
      <OrganizationProfileForm creating @save="create" />
    </template>
    <p v-else><NuxtLink :to="localePath('/')">{{ text('Sign in to create an organization.', 'Connectez-vous pour créer une organisation.') }}</NuxtLink></p>
  </div>
</template>

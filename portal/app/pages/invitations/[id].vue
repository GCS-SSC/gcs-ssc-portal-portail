<script setup lang="ts">
import { demoLoginAlias } from '~/domain'
const portal = usePortal()
const route = useRoute()
const { locale, localize, localePath } = useLocale()
const text = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const invitation = computed(() => portal.state.value.invitations.find(item => item.id === route.params.id))
const organization = computed(() => portal.state.value.organizations.find(item => item.id === invitation.value?.organizationId))
const failed = ref(false)
const accepted = ref(false)
watch(() => route.params.id, () => { failed.value = false; accepted.value = false })
function accept() {
  if (!invitation.value) return
  accepted.value = portal.acceptInvitation(invitation.value.id)
  failed.value = !accepted.value
}
</script>
<template>
  <div>
    <h1 class="page-heading">{{ text('Organization invitation', 'Invitation à une organisation') }}</h1>
    <template v-if="invitation && organization">
      <p>{{ text('A local demo invitation for', 'Une invitation de démonstration locale pour') }} <strong>{{ invitation.name }}</strong> ({{ demoLoginAlias(invitation.personId) }}) {{ text('to join', 'à rejoindre') }} <strong>{{ localize(organization.name) }}</strong>.</p>
      <p>{{ text('Accepting switches this browser to the invited demo persona. No email address or password is stored. Membership alone does not grant access to business records.', 'L’acceptation change ce navigateur vers le personnage invité. Aucune adresse courriel ni aucun mot de passe n’est conservé. L’adhésion seule ne donne pas accès aux dossiers métier.') }}</p>
      <gcds-error-message v-if="failed" message-id="invitation-action-error" :lang="locale" role="alert">{{ text('The invitation could not be accepted. It may have already been used.', 'L’invitation n’a pas pu être acceptée. Elle a peut-être déjà été utilisée.') }}</gcds-error-message>
      <gcds-notice v-if="accepted || invitation.status === 'accepted'" class="feedback-notice" notice-role="success" :notice-title="text('Invitation accepted locally', 'Invitation acceptée localement')" notice-title-tag="h2" :lang="locale" role="status"><NuxtLink :to="localePath(`/home?organization=${organization.id}`)">{{ text('Go to organization', 'Accéder à l’organisation') }}</NuxtLink></gcds-notice>
      <gcds-button v-else @gcdsClick="accept">{{ text('Accept local invitation', 'Accepter l’invitation locale') }}</gcds-button>
    </template>
    <p v-else class="empty-state">{{ text('Invitation not found. Reset demo restores the seeded data.', 'Invitation introuvable. Réinitialiser la démo restaure les données initiales.') }}</p>
  </div>
</template>

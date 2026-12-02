<script setup lang="ts">
import { z } from 'zod'
import { organizationApi } from '~/domain/applicant-organization'

const props = defineProps<{ organizationId: string }>()
const router = useRouter()
const { t, locale, portalPath } = usePortalLocale()
const email = ref('')
const pending = ref(false)
const error = ref(false)
const invitation = shallowRef<{ href: string; expiresAt: string }>()

async function invite() {
  if (pending.value || !email.value.trim()) return
  pending.value = true
  error.value = false
  invitation.value = undefined
  try {
    const created = z.object({ token: z.string(), expiresAt: z.iso.datetime() }).parse(await $fetch(
      `${organizationApi(props.organizationId)}/invitations`,
      { method: 'POST', body: { email: email.value.trim() } }
    ))
    const path = router.resolve({ ...portalPath('/people-and-profile'), hash: `#invitation=${encodeURIComponent(created.token)}` }).href
    invitation.value = { href: new URL(path, window.location.origin).href, expiresAt: created.expiresAt }
    email.value = ''
  } catch {
    error.value = true
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="funding-application">
    <gcds-heading tag="h2">{{ t('Invitations', 'Invitations') }}</gcds-heading>
    <form @submit.prevent.stop="invite">
      <gcds-error-message v-if="error" message-id="organization-invitation-error" role="alert">
        {{ t('The invitation could not be created. Check the email address and try again.', 'Impossible de créer l’invitation. Vérifiez l’adresse courriel et réessayez.') }}
      </gcds-error-message>
      <gcds-input input-id="invite-email" name="email" type="email" :label="t('Email address of the person to invite', 'Adresse courriel de la personne à inviter')" :lang="locale" :value="email" required @gcdsInput="email = $event.detail" />
      <div class="funding-actions">
        <gcds-button type="submit" :lang="locale" :disabled="pending">{{ t('Create invitation link', 'Créer un lien d’invitation') }}</gcds-button>
      </div>
    </form>
    <gcds-notice v-if="invitation" notice-role="success" notice-title-tag="h3" :lang="locale"
      :notice-title="t('Invitation created', 'Invitation créée')" role="status">
      <p>{{ t('Copy this link and send it directly to the person you invited.', 'Copiez ce lien et transmettez-le directement à la personne invitée.') }}</p>
      <gcds-input input-id="invite-link" :lang="locale" :value="invitation.href" readonly :label="t('Invitation link', 'Lien d’invitation')" />
      <p>{{ t('Expires', 'Expire le') }} {{ new Date(invitation.expiresAt).toLocaleString(locale) }}</p>
    </gcds-notice>
  </section>
</template>

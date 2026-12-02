<script setup lang="ts">
import { z } from 'zod'
import { organizationsApi, organizationSchema } from '~/domain/applicant-organization'

const props = defineProps<{ invitation?: string }>()
const emit = defineEmits<{ selected: [id: string] }>()
const { t, locale } = usePortalLocale()
const name = ref('')
const pending = ref(false)
const error = ref(false)

watch(() => props.invitation, () => { error.value = false })

async function save() {
  if (pending.value || (!props.invitation && !name.value.trim())) return
  const invitation = props.invitation
  pending.value = true
  error.value = false
  try {
    const id = invitation
      ? z.object({ organizationId: z.string() }).parse(await $fetch(`${organizationsApi}/invitations/accept`, {
        method: 'POST', body: { token: invitation }
      })).organizationId
      : organizationSchema.parse(await $fetch(organizationsApi, {
        method: 'POST', body: { name: name.value.trim() }
      })).id
    name.value = ''
    emit('selected', id)
  } catch {
    error.value = true
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="funding-application">
    <gcds-heading tag="h2">{{ invitation ? t('Accept invitation', 'Accepter l’invitation') : t('Create an organization', 'Créer une organisation') }}</gcds-heading>
    <form @submit.prevent.stop="save">
      <gcds-error-message v-if="error" message-id="organization-entry-error" role="alert">
        {{ invitation
          ? t('This invitation could not be accepted. Use the account it was sent to, or ask the owner for a new invitation.', 'Impossible d’accepter cette invitation. Utilisez le compte auquel elle a été envoyée ou demandez une nouvelle invitation au propriétaire.')
          : t('The organization could not be created. Check its name and try again.', 'Impossible de créer l’organisation. Vérifiez son nom et réessayez.') }}
      </gcds-error-message>
      <gcds-input v-if="!invitation" input-id="new-organization" name="organization" :label="t('Organization name', 'Nom de l’organisation')" :lang="locale" :value="name" required @gcdsInput="name = $event.detail" />
      <p v-else>{{ t('Join the organization using the account you are signed in with.', 'Joignez-vous à l’organisation avec le compte auquel vous êtes connecté.') }}</p>
      <div class="funding-actions">
        <gcds-button type="submit" :disabled="pending" :lang="locale">{{ invitation ? t('Accept invitation', 'Accepter l’invitation') : t('Create organization', 'Créer l’organisation') }}</gcds-button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
import { z } from 'zod'
import { organizationApi } from '~/domain/applicant-organization'
import type { membershipSchema } from '~/domain/applicant-organization'

const props = defineProps<{ organizationId: string; members: z.infer<typeof membershipSchema>[] }>()
const emit = defineEmits<{ transferred: [] }>()
const { locale, t } = usePortalLocale()
const candidates = computed(() => props.members.filter(member => member.role === 'member'))
const userId = ref('')
const selected = computed(() => candidates.value.find(member => member.id === userId.value))
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const transferButton = useTemplateRef<HTMLElement>('transferButton')
const pending = ref(false)
const failure = ref(false)
function choose(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') userId.value = event.detail
}
function close() {
  if (pending.value) return
  dialog.value?.close()
  transferButton.value?.focus()
}
async function transfer() {
  if (!selected.value || pending.value) return
  pending.value = true
  failure.value = false
  try {
    z.object({ ownerId: z.string() }).parse(await $fetch(organizationApi(props.organizationId) + '/owner', {
      method: 'PUT', body: { userId: selected.value.id },
    }))
    dialog.value?.close()
    emit('transferred')
  } catch {
    failure.value = true
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <gcds-heading tag="h2">{{ t('Transfer ownership', 'Transférer la propriété') }}</gcds-heading>
  <p v-if="!candidates.length">{{ t('Invite a member before transferring ownership.', 'Invitez une personne avant de transférer la propriété.') }}</p>
  <template v-else>
    <gcds-select select-id="next-owner" name="next-owner" :label="t('New owner', 'Nouveau propriétaire')"
      :value="userId" :lang="locale" :default-value="t('Select a member', 'Sélectionnez une personne')" @gcdsChange="choose">
      <option v-for="member in candidates" :key="member.id" :value="member.id">{{ member.name }}</option>
    </gcds-select>
    <gcds-button ref="transferButton" type="button" :disabled="!selected" :lang="locale" @gcdsClick="dialog?.showModal()">
      {{ t('Transfer ownership', 'Transférer la propriété') }}
    </gcds-button>
    <dialog ref="dialog" aria-labelledby="ownership-confirm" @cancel.prevent="close">
      <h2 id="ownership-confirm">{{ t('Confirm ownership transfer', 'Confirmer le transfert de propriété') }}</h2>
      <p>{{ t('The selected member will become the owner and you will become a member.', 'La personne sélectionnée deviendra propriétaire et vous deviendrez membre.') }}</p>
      <p>{{ selected?.name }}</p>
      <gcds-error-message v-if="failure" message-id="ownership-error" role="alert">
        {{ t('Ownership could not be transferred. Try again.', 'Impossible de transférer la propriété. Réessayez.') }}
      </gcds-error-message>
      <div class="funding-actions">
        <gcds-button type="button" button-role="secondary" :disabled="pending" :lang="locale" @gcdsClick="close">{{ t('Cancel', 'Annuler') }}</gcds-button>
        <gcds-button type="button" :disabled="pending" :lang="locale" @gcdsClick="transfer">{{ t('Confirm transfer', 'Confirmer le transfert') }}</gcds-button>
      </div>
    </dialog>
  </template>
</template>

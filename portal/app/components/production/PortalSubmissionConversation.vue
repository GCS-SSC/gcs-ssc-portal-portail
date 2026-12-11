<script setup lang="ts">
type ConversationMessage = { kind: 'request' | 'reply' | 'closed'; date: string; body: string; sequence: number; reviewerName?: string }

defineProps<{
  thread: readonly ConversationMessage[]
  requests: readonly { requestId: string; threadId: string; message: string; sequence: number }[]
  responses: Record<string, string>
  pending: boolean
}>()
const emit = defineEmits<{
  input: [requestId: string, event: Event]
  reply: [requestId: string, threadId: string]
}>()
const { t, locale } = usePortalLocale()

function messageLabel(message: ConversationMessage, index: number) {
  if (message.kind === 'reply') return t('Response from your organization', 'Réponse de votre organisation')
  if (message.kind === 'closed') return t('Information request closed', 'Demande de renseignements fermée')
  if (message.reviewerName) return t(`Request from ${message.reviewerName}`, `Demande de ${message.reviewerName}`)
  return index ? t('Follow-up request from reviewer', 'Demande de suivi de l’équipe de traitement')
    : t('Request from reviewer', 'Demande de l’équipe de traitement')
}
</script>

<template>
  <section class="claim-section">
    <h2>{{ t('Respond to request', 'Répondre à la demande') }}</h2>
    <gcds-notice :lang="locale" :notice-role="requests.length ? 'warning' : 'info'" notice-title-tag="h3"
      :notice-title="requests.length ? t('Response requested', 'Réponse demandée') : t('Request history', 'Historique des demandes')">
      <gcds-text margin-bottom="0">{{ requests.length
        ? t('Your reply stays with this submission.', 'Votre réponse reste associée à cette soumission.')
        : t('You can read the conversation and any replies.', 'Vous pouvez lire la conversation et les réponses.') }}</gcds-text>
    </gcds-notice>
    <h3>{{ t('Conversation', 'Conversation') }}</h3>
    <ol class="claim-thread">
      <li v-for="(message, index) in thread" :key="message.sequence" :class="{ reply: message.kind === 'reply' }">
        <strong>{{ messageLabel(message, index) }}</strong>
        <p class="claim-small"><time :datetime="message.date">{{ new Date(message.date).toLocaleString(locale) }}</time></p>
        <p v-if="message.body" class="request-message">{{ message.body }}</p>
      </li>
    </ol>
    <form v-for="{ requestId, threadId, message, sequence } in requests" :key="sequence" class="claim-section" novalidate
      @submit.prevent.stop="emit('reply', requestId, threadId)">
      <h3>{{ requests.length === 1
        ? t('Your reply to the latest request', 'Votre réponse à la dernière demande')
        : t('Your reply to this request', 'Votre réponse à cette demande') }}</h3>
      <gcds-textarea class="claim-wide-field" :lang="locale" :textarea-id="`reply-${sequence}`" name="response"
        :label="t('Response', 'Réponse')"
        :hint="requests.length > 1 ? message : t('Your response is separate from the original submitted answers.', 'Votre réponse est distincte des réponses soumises initialement.')"
        required validate-on="other" :rows="5" :value.prop="responses[requestId] ?? ''" :maxlength="5000"
        :disabled="pending" @gcdsInput="emit('input', requestId, $event)" />
      <div class="claim-actions">
        <gcds-button size="small" type="submit" :disabled="pending || !responses[requestId]?.trim()">
          {{ t('Send reply', 'Envoyer la réponse') }}
        </gcds-button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.request-message { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>

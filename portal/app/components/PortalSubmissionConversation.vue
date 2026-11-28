<script setup lang="ts">
const props = defineProps<{ variant: string; contributor: boolean; forecast?: boolean }>()
const emit = defineEmits<{ go: [state: string]; sent: [] }>()
const response = defineModel<string>({ required: true })
const sentReplies = defineModel<string[]>('sentReplies', { required: true })
const { locale } = usePortalLocale()
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }

const sent = computed(() => ['response-sent', 'request-history', 'consecutive-requests'].includes(props.variant))
const followUpSaved = ref(false)
const openAfterSend = computed(() => ['response-sent', 'consecutive-requests'].includes(props.variant))
const saved = computed(() => props.variant.endsWith('-saved') || followUpSaved.value)
watch([sentReplies, response], () => { followUpSaved.value = false })
const attempted = ref(false)
const correction = computed(() => (attempted.value || props.variant === 'response-correction') && !response.value.trim())
const correctionMessage = computed(() => t('Enter a response before saving or sending.', 'Entrez une réponse avant de l’enregistrer ou de l’envoyer.'))
const field = useTemplateRef('field')
const consecutive = computed(() => props.variant === 'consecutive-requests')

const forecastMessages = [
  { kind: 'request', date: '10:00', body: { en: 'Please explain how the December travel estimate was calculated.', fr: 'Veuillez expliquer le calcul des déplacements prévus en décembre.' } },
  { kind: 'reply', date: '11:00', body: { en: 'The estimate covers site visits planned for December.', fr: 'L’estimation couvre les visites prévues en décembre.' } },
  { kind: 'request', date: '12:00', body: { en: 'Please confirm how many site visits are planned and the estimated cost per visit.', fr: 'Veuillez confirmer le nombre de visites prévues et le coût estimé de chacune.' } }
]
const messages = [
  { kind: 'request', date: '10:00', body: { en: 'Please clarify how workshop facilitator costs were calculated.', fr: 'Veuillez préciser comment les coûts d’animation ont été calculés.' } },
  { kind: 'request', date: '10:30', body: { en: 'Please also confirm whether the total covers preparation time.', fr: 'Veuillez également confirmer si le total comprend le temps de préparation.' } },
  { kind: 'reply', date: '11:00', body: { en: 'The total covers workshop preparation and delivery by the facilitators.', fr: 'Le total comprend la préparation et l’animation des ateliers.' } },
  { kind: 'reply', date: '11:30', body: { en: 'Yes, the facilitator hours include time spent preparing the workshops.', fr: 'Oui, les heures d’animation comprennent la préparation des ateliers.' } },
  { kind: 'request', date: '12:00', body: { en: 'Please include the number of hours and the hourly rate used to calculate the total.', fr: 'Veuillez indiquer le nombre d’heures et le taux horaire utilisés pour calculer le total.' } }
]
const thread = computed(() => {
  const base = props.forecast ? forecastMessages : consecutive.value ? messages : messages.filter((_, index) => [0, 2, 4].includes(index))
  return [...base, ...sentReplies.value.map(text => ({ kind: 'reply', date: '10:00', body: { en: text, fr: text } }))]
})
async function finish(send: boolean) {
  attempted.value = true
  if (!response.value.trim()) {
    if (props.contributor) emit('go', 'response-correction')
    await nextTick()
    field.value?.focus()
    return
  }
  if (send && !props.contributor) {
    sentReplies.value = [...sentReplies.value, response.value.trim()]
    response.value = ''
    attempted.value = false
    emit('sent')
    if (openAfterSend.value) await nextTick().then(() => field.value?.focus())
    else emit('go', 'response-sent')
    return
  }
  if (openAfterSend.value) {
    followUpSaved.value = true
    return
  }
  emit('go', send ? 'response-sent' : props.contributor ? 'contributor-saved' : 'manager-saved')
}
</script>

<template>
  <section class="claim-section">
    <gcds-notice v-if="saved" :lang="locale" notice-role="success" notice-title-tag="h2" :notice-title="t('Response draft saved', 'Brouillon de réponse enregistré')">
      <gcds-text margin-bottom="0">{{ t('Response draft saved locally (simulated). Nothing was sent.', 'Brouillon de réponse enregistré localement (simulation). Rien n’a été envoyé.') }}</gcds-text>
    </gcds-notice>
    <h2>{{ t('Respond to request', 'Répondre à la demande') }}</h2>
    <gcds-notice :lang="locale" :notice-role="sent ? 'info' : 'warning'" notice-title-tag="h3" :notice-title="sent ? t('Response sent', 'Réponse envoyée') : t('Response requested', 'Réponse demandée')">
      <gcds-text margin-bottom="0">{{ openAfterSend ? t('You can send another reply in this conversation.', 'Vous pouvez envoyer une autre réponse dans cette conversation.') : sent ? t('You can read the conversation and the response already sent.', 'Vous pouvez lire la conversation et la réponse envoyée.') : forecast ? t('Reply to the latest request. Your response stays with this forecast.', 'Répondez à la dernière demande. Votre réponse reste associée à ces prévisions.') : t('Reply to the latest request. Your response stays with this claim.', 'Répondez à la dernière demande. Votre réponse reste associée à cette demande.') }}</gcds-text>
    </gcds-notice>
    <h3>{{ t('Conversation', 'Conversation') }}</h3>
    <ol class="claim-thread">
      <li v-for="(message, index) in thread" :key="index" :class="{ reply: message.kind === 'reply' }">
        <strong>{{ message.kind === 'reply' ? t('Response from Maple Community Collective', 'Réponse du Collectif communautaire Maple') : index ? t('Follow-up request from reviewer', 'Demande de suivi de l’équipe de traitement') : t('Request from reviewer', 'Demande de l’équipe de traitement') }}</strong>
        <p class="claim-small">{{ t('November', 'Novembre') }} {{ index >= thread.length - sentReplies.length ? 5 : 4 }}, 2026, {{ message.date }} UTC</p>
        <p>{{ message.body[locale] }}</p>
      </li>
    </ol>
    <form v-if="!sent || openAfterSend" class="claim-section" novalidate @submit.prevent.stop="finish(!contributor)">
      <h3>{{ t('Your reply to the latest request', 'Votre réponse à la dernière demande') }}</h3>
      <gcds-error-summary v-if="correction" :lang="locale" :listen="false" :heading="t('There was a problem', 'Un problème est survenu')" :errorLinks.prop="{ '#claim-response-field': correctionMessage }" />
      <gcds-textarea id="claim-response-field" ref="field" class="claim-wide-field" :lang="locale" textarea-id="claim-response" name="response" :label="t('Response', 'Réponse')" :hint="t('Your response is separate from the original submitted answers.', 'Votre réponse est distincte des réponses soumises initialement.')" required validate-on="other" :rows="5" :value.prop="response" :error-message="correction ? correctionMessage : ''" @gcdsInput="response = $event.detail" />
      <div class="claim-actions">
        <gcds-button size="small" button-role="secondary" @gcdsClick="finish(false)">{{ t('Save response draft', 'Enregistrer le brouillon') }}</gcds-button>
        <gcds-button v-if="!contributor" size="small" type="submit">{{ t('Send response (simulated)', 'Envoyer la réponse (simulation)') }}</gcds-button>
      </div>
      <p class="claim-small">{{ contributor ? t('A Manager can review and send this response.', 'Un gestionnaire peut vérifier et envoyer cette réponse.') : t('Sending keeps this response in the conversation in this preview.', 'L’envoi ajoute la réponse à la conversation dans cet aperçu.') }}</p>
      <p class="claim-small">{{ t('Saving keeps this response in this preview. Nothing is sent.', 'L’enregistrement conserve la réponse dans cet aperçu. Rien n’est envoyé.') }}</p>
    </form>
  </section>
</template>

<script setup lang="ts">
import { nanoid } from 'nanoid'
import { allocatedDraftId, applicantEndpoint, applicantStatus, answersByForm, draftSchema, followUpsSchema, publicationSchema } from '~/domain/applicant-business'
import type { ApplicantFollowUpAction, ApplicantReceipt, ApplicantTarget } from '~/domain/applicant-business'
import PortalSubmissionConversation from './PortalSubmissionConversation.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{ target: ApplicantTarget; workspacePath: string; receipt: ApplicantReceipt; followUpId?: string; from?: 'communications' | 'revisions' }>()
const emit = defineEmits<{ changed: [] }>()
const { t, locale, portalPath } = usePortalLocale()
const endpoint = applicantEndpoint(props.target, `submissions/${encodeURIComponent(props.receipt.submissionId)}/follow-ups`)
const { data, status, load } = useApplicantResource(endpoint, followUpsSchema)
const conversation = computed(() => props.from === 'communications' && Boolean(props.followUpId))
const revision = computed(() => props.from === 'revisions' && Boolean(props.followUpId))
const returnOffer = computed(() => entries.value.findLast(entry => entry.payload.action === 'return-offered'))
const returnState = computed(() => entries.value.at(-1))
const pending = ref(false)
const failure = ref<'stale' | 'denied' | 'request'>()
const feedback = ref<'pickup' | 'reply'>()
const messages = ref<Record<string, string>>({})
const command = shallowRef<{ key: string; id: string }>()
const entries = computed(() => data.value?.entries.filter(entry => entry.revision === props.receipt.revision && (!props.followUpId
  || (props.from === 'communications' && 'threadId' in entry.payload && entry.payload.threadId === props.followUpId)
  || (props.from === 'revisions' && 'returnId' in entry.payload && entry.payload.returnId === props.followUpId))) ?? [])
const current = computed(() => !props.receipt.terminal && data.value?.canRespond && data.value.revision === props.receipt.revision && Boolean(data.value?.nativeId && data.value?.nativeSubmissionId))
const latestReturns = computed(() => {
  const records = new Map<string, number>()
  for (const entry of entries.value) if ('returnId' in entry.payload) records.set(entry.payload.returnId, entry.sequence)
  return records
})
const latestQuestions = computed(() => {
  const records = new Map<string, number>()
  for (const entry of entries.value) if ('requestId' in entry.payload) records.set(entry.payload.requestId, entry.sequence)
  return records
})

const thread = computed(() => entries.value
  .filter(({ payload }) => payload.action === 'information-requested' || payload.action === 'information-reply' || payload.action === 'information-closed')
  .map(({ payload, sequence, createdAt }) => ({
    kind: payload.action === 'information-reply' ? 'reply' : payload.action === 'information-closed' ? 'closed' : 'request',
    body: 'message' in payload ? payload.message : '',
    reviewerName: payload.action === 'information-requested' ? payload.reviewerName : undefined,
    date: createdAt,
    sequence,
  } as const)))

const openRequests = computed(() => entries.value.flatMap(({ payload, sequence }) =>
  payload.action === 'information-requested' && current.value && latestQuestions.value.get(payload.requestId) === sequence
    ? [{ requestId: payload.requestId, threadId: payload.threadId, message: payload.message, sequence }] : []))

function writeMessage(id: string, event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') messages.value = { ...messages.value, [id]: event.detail }
}

async function perform(write: () => Promise<void>) {
  if (pending.value) return
  pending.value = true
  failure.value = undefined
  feedback.value = undefined
  try {
    await write()
  } catch (error) {
    const code = applicantStatus(error)
    failure.value = code === 409 ? 'stale' : code === 403 ? 'denied' : 'request'
    if (code === 409) await load()
  } finally {
    pending.value = false
  }
}

function send(action: ApplicantFollowUpAction) {
  const fence = data.value
  if (!fence?.nativeId || !fence.nativeSubmissionId || !current.value) return
  const { revision, sequence, linkId, linkRevision, nativeId, nativeSubmissionId } = fence
  const body = { revision, sequence, linkId, linkRevision, nativeId, nativeSubmissionId, ...action }
  const key = JSON.stringify(body)
  if (command.value?.key !== key) command.value = { key, id: `command-${nanoid()}` }
  const commandId = command.value.id
  void perform(async () => {
    await $fetch(endpoint, { method: 'POST', body: { ...body, commandId } })
    if (action.action === 'information-reply') messages.value = { ...messages.value, [action.requestId]: '' }
    emit('changed')
    feedback.value = action.action === 'return-pickup' ? 'pickup' : 'reply'
    await load()
  })
}

function reply(requestId: string, threadId: string) {
  const message = messages.value[requestId]?.trim()
  if (message) send({ action: 'information-reply', threadId, requestId, message })
}

function pickUpReturn() {
  const offer = returnState.value?.payload
  if (offer?.action === 'return-offered') send({ action: 'return-pickup', returnId: offer.returnId })
}

function openCorrection(sequence: number) {
  const fence = data.value
  if (!fence || !current.value) return
  void perform(async () => {
    const publication = publicationSchema.parse(await $fetch<unknown>(applicantEndpoint(props.target, 'publication')))
    const bundle = publication.bundles.find(item => item.subject === props.target.subject)
    if (!bundle) throw new Error('Correction bundle is unavailable')
    const target = { ...props.target, agencyId: publication.agencyId }
    const submissionId = props.receipt.submissionId
    const correction = { submissionId, sequence, linkId: fence.linkId, linkRevision: fence.linkRevision, revision: fence.revision }
    const { id } = allocatedDraftId.parse(await $fetch<unknown>(applicantEndpoint(target, 'drafts'), { method: 'POST', body: { correction } }))
    const draftEndpoint = applicantEndpoint(target, `drafts/${encodeURIComponent(id)}`)
    try {
      await $fetch<unknown>(draftEndpoint).then(draftSchema.parse)
    } catch (error) {
      if (applicantStatus(error) !== 404) throw error
      const answers = answersByForm(props.receipt.items)
      const financial = props.target.subject === 'claim' || props.target.subject === 'forecast'
      await $fetch<unknown>(draftEndpoint, { method: 'PUT', body: {
        expectedRevision: 0, publicationId: financial ? props.receipt.publicationId : publication.publicationId,
        forms: (financial ? props.receipt.items : bundle.forms).map(({ formId }) => ({ formId, answers: answers[formId] ?? {} })),
        correction,
      } }).then(draftSchema.parse)
    }
    await navigateTo(portalPath(props.workspacePath, { organization: target.organizationId, agency: target.agencyId, draft: id }))
  })
}
</script>

<template>
  <section :class="{ 'funding-application': !conversation && !revision }">
    <gcds-heading v-if="!conversation && !revision" tag="h2">{{ t('Follow-ups', 'Suivis') }}</gcds-heading>
    <p v-if="feedback" role="status">
      {{ feedback === 'reply' ? t('Reply recorded for delivery.', 'Réponse enregistrée pour envoi.') : t('Pickup requested. The draft opens after the return is confirmed.', 'La reprise a été demandée. Le brouillon sera accessible après la confirmation du retour.') }}
    </p>
    <gcds-error-message v-if="failure" message-id="follow-up-error" role="alert">
      <template v-if="failure === 'stale'">{{ t('The follow-up changed. Check its current status before trying again.', 'Le suivi a changé. Vérifiez son état actuel avant de réessayer.') }}</template>
      <template v-else-if="failure === 'denied'">{{ t('You do not have access to complete this action.', 'Vous n’avez pas l’accès nécessaire pour effectuer cette action.') }}</template>
      <template v-else>{{ t('The follow-up could not be completed. Try again.', 'Impossible de terminer le suivi. Réessayez.') }}</template>
    </gcds-error-message>
    <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
    <template v-else>
      <p v-if="!entries.length">{{ t('There are no follow-ups for this revision.', 'Cette version ne contient aucun suivi.') }}</p>
      <PortalSubmissionConversation v-else-if="conversation" :thread="thread" :requests="openRequests"
        :responses="messages" :pending="pending" @input="writeMessage" @reply="reply" />
      <section v-else-if="revision" class="claim-section">
        <h2>{{ t('Returned for changes', 'Retournée pour modification') }}</h2>
        <gcds-notice :lang="locale" notice-role="warning" notice-title-tag="h3"
          :notice-title="t('Changes requested', 'Modifications demandées')">
          <gcds-text v-if="returnOffer?.payload.action === 'return-offered'" margin-bottom="0" class="follow-up-message">
            {{ returnOffer.payload.message }}
          </gcds-text>
          <gcds-text v-if="returnOffer?.payload.action === 'return-offered' && returnOffer.payload.reviewerName" margin-bottom="0">
            {{ t(`Requested by ${returnOffer.payload.reviewerName}`, `Demande de ${returnOffer.payload.reviewerName}`) }}
          </gcds-text>
        </gcds-notice>
        <div v-if="returnState" class="claim-actions">
          <gcds-button v-if="current && returnState.payload.action === 'return-offered'" size="small"
            :lang="locale" :disabled="pending" @gcdsClick="pickUpReturn()">
            {{ t('Review changes and revise', 'Vérifier les modifications et réviser') }}
          </gcds-button>
          <gcds-button v-else-if="current && returnState.payload.action === 'return-confirmed'" size="small"
            :lang="locale" :disabled="pending" @gcdsClick="openCorrection(returnState.sequence)">
            {{ t('Open correction draft', 'Ouvrir le brouillon de correction') }}
          </gcds-button>
          <p v-else-if="returnState.payload.action === 'return-pickup'">{{ t('Pickup requested', 'Reprise demandée') }}</p>
          <p v-else-if="returnState.payload.action === 'return-withdrawn'">{{ t('Return withdrawn', 'Retour retiré') }}</p>
        </div>
      </section>
      <ol v-else class="follow-up-history">
        <li v-for="{ payload, sequence, createdAt } in entries" :key="sequence">
          <template v-if="payload.action === 'information-requested'">
            <gcds-heading tag="h3">{{ t('Information requested', 'Demande de renseignements') }}</gcds-heading>
            <p v-if="payload.reviewerName">{{ t(`Requested by ${payload.reviewerName}`, `Demande de ${payload.reviewerName}`) }}</p>
            <p class="follow-up-message">{{ payload.message }}</p>
            <form v-if="current && latestQuestions.get(payload.requestId) === sequence" novalidate
              @submit.prevent.stop="reply(payload.requestId, payload.threadId)">
              <gcds-textarea :textarea-id="`reply-${sequence}`" name="reply" :label="t('Your reply', 'Votre réponse')"
                :lang="locale" :value="messages[payload.requestId] ?? ''" :maxlength="5000" required validate-on="other"
                :disabled="pending" @gcdsInput="writeMessage(payload.requestId, $event)" />
              <gcds-button type="submit" :lang="locale" :disabled="pending || !messages[payload.requestId]?.trim()">
                {{ t('Send reply', 'Envoyer la réponse') }}
              </gcds-button>
            </form>
          </template>
          <template v-else-if="payload.action === 'information-reply'">
            <gcds-heading tag="h3">{{ t('Reply recorded', 'Réponse enregistrée') }}</gcds-heading>
            <p class="follow-up-message">{{ payload.message }}</p>
          </template>
          <template v-else-if="payload.action === 'return-offered'">
            <gcds-heading tag="h3">{{ t('Returned for correction', 'Retourné pour correction') }}</gcds-heading>
            <p v-if="payload.reviewerName">{{ t(`Requested by ${payload.reviewerName}`, `Demande de ${payload.reviewerName}`) }}</p>
            <p class="follow-up-message">{{ payload.message }}</p>
            <gcds-button v-if="current && latestReturns.get(payload.returnId) === sequence" :lang="locale" :disabled="pending"
              @gcdsClick="send({ action: 'return-pickup', returnId: payload.returnId })">{{ t('Accept return', 'Accepter le retour') }}</gcds-button>
          </template>
          <template v-else-if="payload.action === 'return-confirmed'">
            <gcds-heading tag="h3">{{ t('Return confirmed', 'Retour confirmé') }}</gcds-heading>
            <gcds-button v-if="current && latestReturns.get(payload.returnId) === sequence" :lang="locale" :disabled="pending"
              @gcdsClick="openCorrection(sequence)">{{ t('Open correction draft', 'Ouvrir le brouillon de correction') }}</gcds-button>
          </template>
          <gcds-heading v-else-if="payload.action === 'return-pickup'" tag="h3">{{ t('Pickup requested', 'Reprise demandée') }}</gcds-heading>
          <gcds-heading v-else-if="payload.action === 'return-withdrawn'" tag="h3">{{ t('Return withdrawn', 'Retour retiré') }}</gcds-heading>
          <gcds-heading v-else-if="payload.action === 'information-closed'" tag="h3">{{ t('Information request closed', 'Demande de renseignements fermée') }}</gcds-heading>
          <gcds-heading v-else tag="h3">{{ t('Financial record linked', 'Dossier financier lié') }}</gcds-heading>
          <p><time :datetime="createdAt">{{ new Date(createdAt).toLocaleString(locale) }}</time></p>
        </li>
      </ol>
      <gcds-button button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="load">{{ t('Refresh follow-ups', 'Actualiser les suivis') }}</gcds-button>
    </template>
  </section>
</template>

<style scoped>
.follow-up-history { display: grid; gap: var(--gcds-spacing-300); }
.follow-up-message { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>

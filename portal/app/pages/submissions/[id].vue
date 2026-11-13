<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { bundleSchema } from '../../domain/models'
import type { Attachment, Bundle, Status } from '../../domain/models'
import { validateAnswers } from '../../survey'
import type { AttachmentMetadata, SurveyAnswers } from '../../survey'
import { usePortal } from '../../composables/usePortal'
import { useLocale } from '../../composables/useLocale'
import type { EditorErrorContext } from '../../composables/useLocalErrorIndex'

const route = useRoute()
const router = useRouter()
const portal = usePortal()
const { locale, localize, localePath } = useLocale()
const words = {
  en: {
    errorTitle: 'Review the marked forms', savedTitle: 'Saved in this browser', sentTitle: 'Response sent', withdrawnTitle: 'Submission withdrawn', closedTitle: 'Applications closed',
    back: 'Back to overview', unavailable: 'Submission unavailable', unavailableText: 'This submission does not belong to your current organization, or you do not have access to its subject.', home: 'Go to Home', organization: 'Organization', subject: 'Subject', reference: 'Record ID', forms: 'Forms in this submission', form: 'Form', review: 'Review and submit', reviewOnly: 'Review', saved: 'Draft saved locally. No information was sent.', save: 'Save draft', savingHint: 'Save an unfinished draft before leaving. This demo stores changes in this browser only.', readOnly: 'You have read access. A Contributor can edit drafts and a Manager can submit them.', complete: 'Ready for review', incomplete: 'Needs answers', progress: 'forms ready for review', previous: 'Previous form', next: 'Continue', reviewIntro: 'Review each form and the listed file details.', edit: 'Edit', viewForm: 'View form', submit: 'Submit (simulated)', submitted: 'Submission received (simulated)', receiptText: 'A copy of your forms, answers and file details is saved in this browser. The status remains Submitted until review begins. Nothing was sent to a government service.', frozen: 'Original submitted answers', frozenText: 'This is the saved copy of your submission.', attachments: 'Attachments', attachmentsHint: 'Only the file name, size and type are saved. Files are not uploaded, read or retained.', none: 'No attachment metadata selected.', delete: 'Delete draft', deleteTitle: 'Delete this draft?', deleteText: 'This permanently removes the local draft and its attachment metadata from this demo. Submitted records are retained.', withdraw: 'Withdraw submission', withdrawTitle: 'Withdraw this submission?', withdrawText: 'You can withdraw only before review starts. This keeps the original answers, attachment metadata, outcome and history as a read-only record.', cancel: 'Cancel', confirmWithdraw: 'Withdraw (simulated)', confirmDelete: 'Delete draft', history: 'Status history', followups: 'Information requests and responses', request: 'Information request', response: 'Response', responseHint: 'Your response is separate from the original submitted answers.', saveResponse: 'Save response draft', sendResponse: 'Send response (simulated)', savedResponse: 'Response draft saved locally.', sentResponse: 'Response sent (simulated). The submission is now Under review.', responseRequired: 'Enter a response before saving or sending.', followupReadonly: 'A Contributor can prepare a response. A Manager can send it.', outcome: 'Outcome', noOutcome: 'No outcome has been assigned.', closed: 'This funding opportunity is closed. Existing answers remain readable; applications cannot be submitted.', failed: 'The action could not be completed. Check your access and the current submission status, then try again.', validation: 'Some forms need attention. Open each form marked Needs answers, correct the highlighted fields and review again.', unsaved: 'You have unsaved changes. Leave without saving them?', manager: 'A Manager grant for this subject is required to submit.', withdrawBlocked: 'Withdrawal is available only while Submitted, before review starts.', responseSent: 'Sent', savedAt: 'Last saved', by: 'by', exit: 'Close', permissionChanged: 'Access or record state has changed. Reopen the submission to continue.', draft: 'Draft', submittedStatus: 'Submitted', underReview: 'Under review', informationRequested: 'Information requested', completed: 'Completed', withdrawn: 'Withdrawn', successful: 'Successful', unsuccessful: 'Unsuccessful', undecided: 'Undecided', confirm: 'Confirm', simulated: 'Local demo', required: 'Required', access: 'Your subject access', viewer: 'Viewer', contributor: 'Contributor', managerLevel: 'Manager', agreementScope: 'This agreement only', applicationScope: 'Applications for this organization', details: 'Submission details', sections: 'Submission sections', jumpAnswers: 'Original answers', jumpRequests: 'Requests and responses', jumpHistory: 'Status history', reviewReady: 'All forms are ready for review.', followupSaved: 'Response draft saved', deleteDone: 'Draft deleted', withdrawnDone: 'Submission withdrawn (simulated).'
  },
  fr: {
    errorTitle: 'Vérifiez les formulaires indiqués', savedTitle: 'Enregistré dans ce navigateur', sentTitle: 'Réponse envoyée', withdrawnTitle: 'Soumission retirée', closedTitle: 'Période de réception terminée',
    back: 'Retour à l’aperçu', unavailable: 'Soumission non accessible', unavailableText: 'Cette soumission n’appartient pas à votre organisation actuelle, ou vous n’avez pas accès à son sujet.', home: 'Aller à l’accueil', organization: 'Organisation', subject: 'Sujet', reference: 'Identifiant du dossier', forms: 'Formulaires de cette soumission', form: 'Formulaire', review: 'Réviser et soumettre', reviewOnly: 'Réviser', saved: 'Brouillon enregistré localement. Aucun renseignement n’a été envoyé.', save: 'Enregistrer le brouillon', savingHint: 'Enregistrez votre brouillon, même incomplet, avant de quitter. Cette démo conserve les modifications uniquement dans ce navigateur.', readOnly: 'Vous avez un accès en lecture. Un contributeur peut modifier les brouillons et un gestionnaire peut les soumettre.', complete: 'Prêt pour révision', incomplete: 'Réponses requises', progress: 'formulaires prêts pour révision', previous: 'Formulaire précédent', next: 'Continuer', reviewIntro: 'Vérifiez chaque formulaire et les détails des fichiers indiqués.', edit: 'Modifier', viewForm: 'Voir le formulaire', submit: 'Soumettre (simulation)', submitted: 'Soumission reçue (simulation)', receiptText: 'Une copie des formulaires, des réponses et des détails des fichiers est enregistrée dans ce navigateur. Le statut reste Soumis jusqu’au début de l’examen. Aucun renseignement n’a été transmis à un service gouvernemental.', frozen: 'Réponses originales soumises', frozenText: 'Voici la copie enregistrée de votre soumission.', attachments: 'Pièces jointes', attachmentsHint: 'Seuls le nom, la taille et le type du fichier sont enregistrés. Les fichiers ne sont ni téléversés, ni lus, ni conservés.', none: 'Aucune métadonnée de pièce jointe sélectionnée.', delete: 'Supprimer le brouillon', deleteTitle: 'Supprimer ce brouillon?', deleteText: 'Cette action supprime définitivement le brouillon local et les métadonnées des pièces jointes de cette démo. Les soumissions sont conservées.', withdraw: 'Retirer la soumission', withdrawTitle: 'Retirer cette soumission?', withdrawText: 'Le retrait est possible uniquement avant le début de l’examen. Les réponses originales, les métadonnées des pièces jointes, le résultat et l’historique sont conservés en lecture seule.', cancel: 'Annuler', confirmWithdraw: 'Retirer (simulation)', confirmDelete: 'Supprimer le brouillon', history: 'Historique des statuts', followups: 'Demandes de renseignements et réponses', request: 'Demande de renseignements', response: 'Réponse', responseHint: 'Votre réponse est distincte des réponses originales soumises.', saveResponse: 'Enregistrer le brouillon de réponse', sendResponse: 'Envoyer la réponse (simulation)', savedResponse: 'Brouillon de réponse enregistré localement.', sentResponse: 'Réponse envoyée (simulation). La soumission est maintenant En cours d’examen.', responseRequired: 'Saisissez une réponse avant d’enregistrer ou d’envoyer.', followupReadonly: 'Un contributeur peut préparer une réponse. Un gestionnaire peut l’envoyer.', outcome: 'Résultat', noOutcome: 'Aucun résultat n’a été attribué.', closed: 'Cette possibilité de financement est fermée. Les réponses existantes restent accessibles, mais les demandes ne peuvent pas être soumises.', failed: 'L’action n’a pas pu être effectuée. Vérifiez votre accès et le statut actuel de la soumission, puis réessayez.', validation: 'Certains formulaires nécessitent une correction. Ouvrez chaque formulaire marqué Réponses requises, corrigez les champs indiqués et révisez à nouveau.', unsaved: 'Des modifications ne sont pas enregistrées. Quitter sans les enregistrer?', manager: 'Un accès de gestionnaire pour ce sujet est requis pour soumettre.', withdrawBlocked: 'Le retrait est possible uniquement au statut Soumis, avant le début de l’examen.', responseSent: 'Envoyée', savedAt: 'Dernier enregistrement', by: 'par', exit: 'Fermer', permissionChanged: 'L’accès ou le statut du dossier a changé. Rouvrez la soumission pour continuer.', draft: 'Brouillon', submittedStatus: 'Soumis', underReview: 'En cours d’examen', informationRequested: 'Renseignements demandés', completed: 'Terminé', withdrawn: 'Retiré', successful: 'Favorable', unsuccessful: 'Défavorable', undecided: 'Indéterminé', confirm: 'Confirmer', simulated: 'Démo locale', required: 'Obligatoire', access: 'Votre accès au sujet', viewer: 'Lecteur', contributor: 'Contributeur', managerLevel: 'Gestionnaire', agreementScope: 'Cette entente seulement', applicationScope: 'Demandes de cette organisation', details: 'Détails de la soumission', sections: 'Sections de la soumission', jumpAnswers: 'Réponses originales', jumpRequests: 'Demandes et réponses', jumpHistory: 'Historique des statuts', reviewReady: 'Tous les formulaires sont prêts pour révision.', followupSaved: 'Brouillon de réponse enregistré', deleteDone: 'Brouillon supprimé', withdrawnDone: 'Soumission retirée (simulation).'
  }
}
const copy = computed(() => words[locale.value])
const id = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
const original = computed(() => portal.getBundle(id.value))
const record = ref<Bundle | null>(null)
const answers = ref<Bundle['answers']>({})
const attachments = ref<Attachment[]>([])
const responses = ref<Record<string, string>>({})
const dirty = ref(false)
function protectNativeExit(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}
watch(dirty, hasChanges => {
  if (hasChanges) window.addEventListener('beforeunload', protectNativeExit)
  else window.removeEventListener('beforeunload', protectNativeExit)
}, { flush: 'sync' })
onBeforeUnmount(() => window.removeEventListener('beforeunload', protectNativeExit))
const showErrors = ref(false)
const feedback = ref<'saved' | 'savedResponse' | 'sentResponse' | 'withdrawnDone' | null>(null)
const problem = ref<'failed' | 'validation' | 'responseRequired' | null>(null)
const errorSummary = ref<HTMLElement | null>(null)
const contentHeading = ref<HTMLElement | null>(null)
const recordHeading = ref<HTMLElement | null>(null)
const receiptHeading = ref<HTMLElement | null>(null)
const requestsHeading = ref<HTMLElement | null>(null)
const dialog = ref<HTMLDialogElement | null>(null)
const confirmation = ref<'withdraw' | 'delete' | null>(null)
let returnFocus: HTMLElement | null = null

watch([id, () => portal.state.value.activeOrganizationId, () => portal.state.value.activePersonId, () => original.value?.updatedAt], (current, previous) => {
  const identityChanged = !previous || current.slice(0, 3).some((value, index) => value !== previous[index])
  record.value = original.value ? bundleSchema.parse(original.value) : null
  answers.value = Object.fromEntries(Object.entries(record.value?.answers ?? {}).map(([key, value]) => [key, { ...value }]))
  attachments.value = (record.value?.attachments ?? []).map(item => ({ ...item }))
  responses.value = Object.fromEntries((record.value?.requests ?? []).map(request => [request.id, request.responseDraft]))
  dirty.value = false
  showErrors.value = false
  if (identityChanged) { feedback.value = null; problem.value = null }
}, { immediate: true })

const forms = computed(() => record.value?.submitted?.forms ?? record.value?.forms ?? [])
const displayedAnswers = computed(() => record.value?.status === 'draft' ? answers.value : record.value?.submitted?.answers ?? {})
const displayedAttachments = computed(() => record.value?.status === 'draft' ? attachments.value : record.value?.submitted?.attachments ?? [])
const formStatus = computed(() => forms.value.map(form => ({ id: form.id, valid: Object.keys(validateAnswers(form.definition, answers.value[form.id] ?? {}, 'submit')).length === 0 })))
const readyCount = computed(() => formStatus.value.filter(form => form.valid).length)
const reviewErrors = computed(() => Object.fromEntries(forms.value.flatMap((form, index) => formStatus.value[index]?.valid ? [] : [[`#review-form-${index}`, localize(form.title)]])))
const isReview = computed(() => route.query.step === 'review')
const selectedForm = computed(() => forms.value.find(form => form.id === route.query.form) ?? forms.value[0])
const selectedIndex = computed(() => forms.value.findIndex(form => form.id === selectedForm.value?.id))
const previousForm = computed(() => forms.value[selectedIndex.value - 1])
const nextForm = computed(() => forms.value[selectedIndex.value + 1])
const scope = computed(() => record.value ? { subjectId: record.value.subjectId, context: record.value.context } : null)
const accessLevel = computed(() => scope.value ? portal.levelFor(scope.value) : null)
const editable = computed(() => record.value?.status === 'draft' && !!scope.value && portal.can(scope.value, 'edit'))
const canSubmit = computed(() => editable.value && !!scope.value && portal.can(scope.value, 'submit'))
const reviewLabel = computed(() => canSubmit.value ? copy.value.review : copy.value.reviewOnly)
const canDelete = computed(() => record.value?.status === 'draft' && !!scope.value && portal.can(scope.value, 'delete'))
const canWithdraw = computed(() => record.value?.status === 'submitted' && !!scope.value && portal.can(scope.value, 'withdraw'))
const canRespond = computed(() => record.value?.status === 'information-requested' && !!scope.value && portal.can(scope.value, 'respond'))
const canSend = computed(() => canRespond.value && !!scope.value && portal.can(scope.value, 'send-response'))
const agreement = computed(() => {
  const context = record.value?.context
  return context?.kind === 'agreement' ? portal.getAgreement(context.agreementId) : null
})
const opportunity = computed(() => {
  const context = record.value?.context
  return context?.kind === 'application' ? portal.getOpportunity(context.opportunityId) : null
})
const parentRecord = computed(() => agreement.value ?? opportunity.value)
const closed = computed(() => opportunity.value?.closed ?? false)
const subject = computed(() => portal.state.value.subjects.find(item => item.id === record.value?.subjectId))
const overview = computed(() => {
  const context = record.value?.context
  return context?.kind === 'agreement' ? `/agreements/${context.agreementId}` : context?.kind === 'application' ? `/funding/${context.opportunityId}` : '/home'
})
watch([() => route.hash, () => record.value?.id], async ([hash]) => {
  if (hash !== '#requests-heading') return
  await nextTick()
  requestsHeading.value?.focus()
  requestsHeading.value?.scrollIntoView({ block: 'start' })
}, { immediate: true, flush: 'post' })
function statusLabel(status: Status) {
  const labels = { draft: copy.value.draft, submitted: copy.value.submittedStatus, 'under-review': copy.value.underReview, 'information-requested': copy.value.informationRequested, completed: copy.value.completed, withdrawn: copy.value.withdrawn }
  return labels[status]
}
function date(value: string) { return new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Toronto' }).format(new Date(value)) }
function actor(personId: string) { return portal.state.value.people.find(person => person.id === personId)?.name ?? copy.value.simulated }
function formAnswers(formId: string): SurveyAnswers { return displayedAnswers.value[formId] ?? {} }
function formAttachments(formId: string): AttachmentMetadata[] { return displayedAttachments.value.filter(item => item.formId === formId).map(({ id: attachmentId, name, size, type }) => ({ id: attachmentId, name, size, type })) }
function updateAnswers(formId: string, value: SurveyAnswers) {
  if (!editable.value) return
  answers.value = { ...answers.value, [formId]: value }
  dirty.value = true
  feedback.value = null
}
function updateAttachments(formId: string, value: AttachmentMetadata[]) {
  if (!editable.value) return
  attachments.value = [...attachments.value.filter(item => item.formId !== formId), ...value.map(item => ({ ...item, formId }))]
  dirty.value = true
  feedback.value = null
}
function readErrorContext(): EditorErrorContext | null {
  const bundle = record.value, form = selectedForm.value, current = original.value
  if (!bundle || !form || !current || bundle.id !== current.id || isReview.value) return null
  return { identity: { organizationId: portal.state.value.activeOrganizationId, personId: portal.state.value.activePersonId,
    bundleId: current.id, revision: current.updatedAt, formId: form.id, access: accessLevel.value, editable: editable.value },
    definition: form.definition, answers: formAnswers(form.id), heading: contentHeading.value }
}
async function goToForm(formId: string) {
  await router.push({ query: { ...route.query, step: undefined, form: formId } })
  await nextTick()
  contentHeading.value?.focus()
}
function openSummaryForm(event: Event) {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return
  const href = event.detail
  const form = forms.value.find((_, index) => href === `#review-form-${index}`)
  if (form) void goToForm(form.id)
}
async function goToReview() {
  await router.push({ query: { ...route.query, step: 'review', form: undefined } })
  await nextTick()
  contentHeading.value?.focus()
}
async function fail(kind: 'failed' | 'validation' | 'responseRequired') {
  problem.value = kind
  feedback.value = null
  await nextTick()
  errorSummary.value?.focus()
}
function save() {
  if (!record.value || !editable.value) return false
  if (!portal.saveDraft({ bundleId: record.value.id, answers: answers.value, attachments: attachments.value })) { void fail('failed'); return false }
  dirty.value = false
  feedback.value = 'saved'
  problem.value = null
  return true
}
async function submit() {
  if (!record.value || !canSubmit.value || closed.value) return
  showErrors.value = true
  if (readyCount.value !== forms.value.length) { await fail('validation'); return }
  if (!save()) return
  if (!portal.submit(record.value.id)) { await fail('failed'); return }
  feedback.value = null
  problem.value = null
  dirty.value = false
  await router.replace({ query: { ...route.query, step: undefined, form: undefined, receipt: '1' } })
  await nextTick()
  receiptHeading.value?.focus()
}
function openConfirmation(kind: 'withdraw' | 'delete') {
  if (kind === 'withdraw' ? !canWithdraw.value : !canDelete.value) return
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  confirmation.value = kind
  dialog.value?.showModal()
}
function closeConfirmation() { dialog.value?.close(); confirmation.value = null; returnFocus?.focus() }
async function confirmAction() {
  if (!record.value) return
  const destination = overview.value
  const kind = confirmation.value
  const succeeded = kind === 'withdraw' ? portal.withdraw(record.value.id) : kind === 'delete' ? portal.deleteDraft(record.value.id) : false
  closeConfirmation()
  if (!succeeded) { await fail('failed'); return }
  dirty.value = false
  if (kind === 'delete') await router.push(localePath(destination))
  else { feedback.value = 'withdrawnDone'; await nextTick(); recordHeading.value?.focus() }
}
function updateResponse(requestId: string, event: Event) {
  if (!canRespond.value) return
  if (event instanceof CustomEvent && typeof event.detail === 'string') { responses.value = { ...responses.value, [requestId]: event.detail }; dirty.value = true; feedback.value = null }
}
async function responseAction(requestId: string, send: boolean) {
  if (!record.value || !canRespond.value) return
  const text = responses.value[requestId] ?? ''
  if (!text.trim()) { await fail('responseRequired'); return }
  const input = { bundleId: record.value.id, requestId, text }
  const succeeded = send ? portal.sendResponse(input) : portal.saveResponse(input)
  if (!succeeded) { await fail('failed'); return }
  dirty.value = false
  feedback.value = send ? 'sentResponse' : 'savedResponse'
  problem.value = null
}
onBeforeRouteLeave(() => !dirty.value || window.confirm(copy.value.unsaved))
onBeforeRouteUpdate(to => {
  if (to.params.id !== route.params.id && dirty.value) return window.confirm(copy.value.unsaved)
})
</script>

<template>
  <section v-if="!record" class="submission-unavailable">
    <h1 class="page-heading">{{ copy.unavailable }}</h1>
    <p>{{ copy.unavailableText }}</p>
    <NuxtLink :to="localePath('/home')">{{ copy.home }}</NuxtLink>
  </section>
  <article v-else class="submission-page">
    <header class="submission-header">
      <p v-if="parentRecord" class="parent-record metadata"><NuxtLink :to="localePath(overview)" :aria-label="`${copy.back} · ${localize(parentRecord.title)}`">← {{ localize(parentRecord.title) }}</NuxtLink><span v-if="agreement"> · {{ agreement.reference }}</span></p>
      <h1 ref="recordHeading" class="page-heading" tabindex="-1">{{ localize(record.title) }}</h1>
      <p class="submission-subject metadata">{{ subject ? localize(subject.label) : '' }}<template v-if="accessLevel"> · {{ accessLevel === 'manager' ? copy.managerLevel : copy[accessLevel] }}</template></p>
      <div class="submission-summary">
        <span class="status" :data-status="record.status">{{ statusLabel(record.status) }}</span>
        <gcds-details class="submission-details" :details-title="copy.details">
          <p class="metadata">{{ copy.reference }}: {{ record.id }}</p>
          <p v-if="accessLevel" class="metadata">{{ copy.access }}: <strong>{{ accessLevel === 'manager' ? copy.managerLevel : copy[accessLevel] }}</strong> · {{ record.context.kind === 'agreement' ? copy.agreementScope : copy.applicationScope }}</p>
          <p class="metadata">{{ copy.savedAt }}: {{ date(record.updatedAt) }}</p>
        </gcds-details>
      </div>
    </header>

    <gcds-error-message v-if="problem && problem !== 'validation'" ref="errorSummary" message-id="submission-action-error" tabindex="-1" :lang="locale" role="alert">{{ copy[problem] }}</gcds-error-message>
    <div role="status"><gcds-notice v-if="feedback" class="feedback-notice" notice-role="success" :notice-title="feedback === 'sentResponse' ? copy.sentTitle : feedback === 'withdrawnDone' ? copy.withdrawnTitle : copy.savedTitle" notice-title-tag="h2" :lang="locale"><p>{{ copy[feedback] }}</p></gcds-notice></div>
    <gcds-notice v-if="closed" class="feedback-notice" notice-role="info" :notice-title="copy.closedTitle" notice-title-tag="h2" :lang="locale"><p>{{ copy.closed }}</p></gcds-notice>
    <section v-if="record.outcome" class="submission-outcome" aria-labelledby="outcome-heading">
      <h2 id="outcome-heading">{{ copy.outcome }}</h2>
      <p><strong>{{ localize(record.outcome.label) }}</strong> <span class="metadata">({{ copy[record.outcome.classification] }})</span></p>
    </section>

    <gcds-notice v-if="record.status === 'submitted' && route.query.receipt === '1'" ref="receiptHeading" class="feedback-notice" notice-role="success" :notice-title="copy.submitted" notice-title-tag="h2" :lang="locale" role="status" tabindex="-1" :aria-label="copy.submitted">
      <p class="submission-prose">{{ copy.receiptText }}</p>
      <dl class="detail-list"><dt>{{ copy.reference }}</dt><dd>{{ record.id }}</dd><dt>{{ copy.submittedStatus }}</dt><dd>{{ record.submitted ? date(record.submitted.at) : '' }}</dd></dl>
    </gcds-notice>

    <template v-if="record.status === 'draft'">
      <p v-if="!editable" class="metadata">{{ copy.readOnly }}</p>
      <div class="workspace submission-workspace">
        <nav class="workspace-nav" :aria-label="copy.forms">
          <h2 class="workspace-nav-heading">{{ copy.forms }}</h2>
          <ol class="submission-tasks">
            <li v-for="(form, index) in forms" :key="form.id">
              <NuxtLink :to="{ query: { ...route.query, step: undefined, form: form.id } }" :aria-current="!isReview && selectedForm?.id === form.id ? 'step' : undefined">
                <span>{{ index + 1 }}. {{ localize(form.title) }}</span>
                <small>{{ formStatus.find(item => item.id === form.id)?.valid ? copy.complete : copy.incomplete }}</small>
              </NuxtLink>
            </li>
            <li><NuxtLink :to="{ query: { ...route.query, step: 'review', form: undefined } }" :aria-current="isReview ? 'step' : undefined">{{ reviewLabel }}</NuxtLink></li>
          </ol>
        </nav>
        <div class="workspace-body">
          <form v-if="isReview" novalidate @submit.prevent="submit">
            <gcds-error-summary v-if="problem === 'validation' && Object.keys(reviewErrors).length" ref="errorSummary" tabindex="-1" role="group" :aria-label="copy.errorTitle" :heading="copy.errorTitle" :error-links="JSON.stringify(reviewErrors)" :listen="false" :lang="locale" @gcdsClick="openSummaryForm" />
            <h2 ref="contentHeading" class="workspace-heading" tabindex="-1">{{ reviewLabel }}</h2>
            <p class="submission-prose">{{ copy.reviewIntro }}</p>
            <p v-if="readyCount === forms.length" class="metadata">{{ copy.reviewReady }}</p>
            <section v-for="(form, index) in forms" :key="form.id" class="review-form">
              <div class="form-heading"><h3 :id="`review-form-${index}`" class="submission-subheading" tabindex="-1">{{ localize(form.title) }}</h3><gcds-button type="button" button-role="secondary" size="small" @gcdsClick="goToForm(form.id)">{{ editable ? copy.edit : copy.viewForm }}</gcds-button></div>
              <p v-if="!formStatus.find(item => item.id === form.id)?.valid" class="review-incomplete">{{ copy.incomplete }}</p>
              <SurveyRenderer :definition="form.definition" :model-value="formAnswers(form.id)" :locale="locale" readonly />
              <section :aria-labelledby="`review-attachments-${form.id}`" aria-describedby="review-attachments-help">
                <h4 :id="`review-attachments-${form.id}`" class="submission-detail-heading">{{ copy.attachments }}</h4>
                <SurveyAttachments class="submission-document-list" :model-value="formAttachments(form.id)" :locale="locale" readonly />
              </section>
            </section>
            <p id="review-attachments-help" class="submission-prose">{{ copy.attachmentsHint }}</p>
            <p v-if="!canSubmit">{{ copy.manager }}</p>
            <div class="form-actions">
              <gcds-button type="button" v-if="editable" button-role="secondary" @gcdsClick="save">{{ copy.save }}</gcds-button>
              <gcds-button v-if="canSubmit" type="submit" :disabled="closed">{{ copy.submit }}</gcds-button>
            </div>
          </form>
          <form v-else-if="selectedForm" novalidate @submit.prevent.stop="save">
            <h2 id="submission-editor-heading" ref="contentHeading" class="workspace-heading" tabindex="-1">{{ localize(selectedForm.title) }}</h2>
            <SurveyRenderer :error-context="readErrorContext" :key="selectedForm.id" :definition="selectedForm.definition" :model-value="formAnswers(selectedForm.id)" :locale="locale" :readonly="!editable" :show-errors="showErrors" @update:model-value="updateAnswers(selectedForm.id, $event)" />
            <section class="submission-attachments" aria-labelledby="editor-attachments-heading" :aria-describedby="!editable ? 'editor-attachments-help' : undefined">
              <h3 id="editor-attachments-heading" class="submission-subheading">{{ copy.attachments }}</h3><p v-if="!editable" id="editor-attachments-help" class="submission-prose">{{ copy.attachmentsHint }}</p>
              <SurveyAttachments class="submission-document-list" :model-value="formAttachments(selectedForm.id)" :locale="locale" :readonly="!editable" @update:model-value="updateAttachments(selectedForm.id, $event)" />
            </section>
            <p v-if="editable" class="metadata submission-prose">{{ copy.savingHint }}</p>
            <div class="form-actions">
              <gcds-button type="button" v-if="editable" button-role="secondary" @gcdsClick="save">{{ copy.save }}</gcds-button>
              <gcds-button type="button" v-if="previousForm" button-role="secondary" @gcdsClick="goToForm(previousForm.id)">{{ copy.previous }}</gcds-button>
              <gcds-button type="button" v-if="nextForm" @gcdsClick="goToForm(nextForm.id)">{{ copy.next }}</gcds-button>
              <gcds-button type="button" v-else @gcdsClick="goToReview">{{ reviewLabel }}</gcds-button>
            </div>
          </form>
        </div>
      </div>
      <div v-if="canDelete" class="destructive-actions"><gcds-button type="button" button-role="danger" @gcdsClick="openConfirmation('delete')">{{ copy.delete }}</gcds-button></div>
    </template>

    <template v-else>
      <nav class="submission-section-nav" :aria-label="copy.sections"><a v-if="record.requests.length" href="#requests-heading">{{ copy.jumpRequests }}</a><a href="#submitted-heading">{{ copy.jumpAnswers }}</a><a href="#history-heading">{{ copy.jumpHistory }}</a></nav>
      <section v-if="record.requests.length" class="submission-requests" aria-labelledby="requests-heading">
        <h2 id="requests-heading" ref="requestsHeading" class="submission-section-heading" tabindex="-1">{{ copy.followups }}</h2>
        <section v-for="(request, index) in record.requests" :key="request.id" class="information-request">
          <h3 class="submission-subheading">{{ copy.request }} {{ index + 1 }}</h3>
          <p class="metadata">{{ date(request.requestedAt) }}</p><p class="preserve-lines submission-prose">{{ localize(request.message) }}</p>
          <section v-for="response in request.responses" :key="response.id" class="sent-response">
            <h4 class="submission-detail-heading">{{ copy.response }}</h4><p class="preserve-lines submission-prose">{{ response.text }}</p>
            <p class="metadata">{{ copy.responseSent }} {{ date(response.sentAt) }} {{ copy.by }} {{ actor(response.actorId) }}</p>
          </section>
          <div v-if="record.status === 'information-requested' && !request.responses.length" class="response-editor">
            <gcds-textarea v-if="canRespond" :key="`${request.id}-${locale}`" :textarea-id="`response-${request.id}`" :value="responses[request.id] ?? ''" :label="copy.response" :hint="copy.responseHint" :lang="locale" :rows="6" required validate-on="other" @gcdsInput="updateResponse(request.id, $event)" />
            <template v-else><h4 class="submission-detail-heading">{{ copy.response }}</h4><p class="preserve-lines submission-prose">{{ responses[request.id] || '—' }}</p></template>
            <p v-if="!canRespond" class="submission-prose">{{ copy.followupReadonly }}</p>
            <div class="form-actions">
              <gcds-button type="button" v-if="canRespond" button-role="secondary" @gcdsClick="responseAction(request.id, false)">{{ copy.saveResponse }}</gcds-button>
              <gcds-button type="button" v-if="canSend" @gcdsClick="responseAction(request.id, true)">{{ copy.sendResponse }}</gcds-button>
            </div>
          </div>
        </section>
      </section>
      <section class="submitted-answers" aria-labelledby="submitted-heading">
        <h2 id="submitted-heading" class="submission-section-heading" tabindex="-1">{{ copy.frozen }}</h2><p class="submission-prose">{{ copy.frozenText }}</p>
        <p id="submitted-attachments-help" class="submission-prose">{{ copy.attachmentsHint }}</p>
        <section v-for="form in forms" :key="form.id" class="review-form">
          <h3 class="submission-subheading">{{ localize(form.title) }}</h3>
          <SurveyRenderer :definition="form.definition" :model-value="formAnswers(form.id)" :locale="locale" readonly />
          <section :aria-labelledby="`submitted-attachments-${form.id}`" aria-describedby="submitted-attachments-help">
            <h4 :id="`submitted-attachments-${form.id}`" class="submission-detail-heading">{{ copy.attachments }}</h4>
            <SurveyAttachments class="submission-document-list" :model-value="formAttachments(form.id)" :locale="locale" readonly />
          </section>
        </section>
      </section>
      <section class="submission-history" aria-labelledby="history-heading">
        <h2 id="history-heading" class="submission-section-heading" tabindex="-1">{{ copy.history }}</h2>
        <ol class="history-list"><li v-for="event in record.history" :key="event.id"><strong>{{ statusLabel(event.status) }}</strong><p class="submission-prose">{{ localize(event.note) }}</p><p class="metadata">{{ date(event.at) }} {{ copy.by }} {{ actor(event.actorId) }}</p></li></ol>
      </section>
      <div class="destructive-actions">
        <gcds-button type="button" v-if="canWithdraw" button-role="danger" @gcdsClick="openConfirmation('withdraw')">{{ copy.withdraw }}</gcds-button>
        <p v-else-if="record.status !== 'withdrawn'" class="metadata">{{ copy.withdrawBlocked }}</p>
      </div>
    </template>

    <dialog ref="dialog" class="submission-dialog" aria-labelledby="confirmation-heading" aria-describedby="confirmation-description" @cancel.prevent="closeConfirmation">
      <h2 id="confirmation-heading">{{ confirmation === 'withdraw' ? copy.withdrawTitle : copy.deleteTitle }}</h2>
      <p><strong>{{ localize(record.title) }}</strong> · {{ record.id }}</p>
      <p id="confirmation-description">{{ confirmation === 'withdraw' ? copy.withdrawText : copy.deleteText }}</p>
      <div class="form-actions"><gcds-button type="button" button-role="secondary" autofocus @gcdsClick="closeConfirmation">{{ copy.cancel }}</gcds-button><gcds-button type="button" button-role="danger" @gcdsClick="confirmAction">{{ confirmation === 'withdraw' ? copy.confirmWithdraw : copy.confirmDelete }}</gcds-button></div>
    </dialog>
  </article>
</template>

<style scoped>
.submission-page { max-width: 76rem; }
.submission-section-nav { display: flex; flex-wrap: wrap; gap: 1rem 1.5rem; margin-block: 1.5rem; padding-block: 1rem; border-block: 1px solid #d6d9dc; }
.submission-section-nav a { display: inline-flex; align-items: center; min-block-size: 2.75rem; padding-block: var(--gcds-spacing-100); padding-inline: 0; }
.submission-header { margin-bottom: var(--gcds-spacing-200); }
.submission-header .metadata { margin-block: 0; }
.submission-header .parent-record, .submission-subject { font: var(--gcds-font-text-small); }
.submission-header h1 { margin-block: var(--gcds-spacing-100); }
.submission-header .status { display: inline-block; }
.submission-summary { display: flex; flex-wrap: wrap; align-items: center; gap: var(--gcds-spacing-100); margin-top: var(--gcds-spacing-50); font: var(--gcds-font-text-small); }
.submission-summary .status { font: inherit; }
.submission-details { font: inherit; min-width: 0; max-inline-size: 100%; }
.submission-details .metadata { font-size: inherit; }
.submission-requests { max-width: 65ch; }
.submission-requests > .submission-section-heading { margin-top: 0; }
.workspace-heading, .submission-section-heading { font: var(--gcds-heading-h3-desktop); }
.workspace-heading { margin-block: 0 var(--gcds-spacing-100); }
.submission-subheading, .workspace-nav-heading { font: var(--gcds-heading-h5-desktop); }
.submission-detail-heading, .submission-document-list :deep(h3) { font: var(--gcds-heading-h6-desktop); }
.submission-prose { max-inline-size: var(--gcds-text-character-limit); }
.submission-outcome { border-left: .3rem solid #26374a; padding: .3rem 1.2rem; margin-block: 1.5rem; }
.submission-outcome h2 { font-size: 1.25rem; margin-block: .3rem; }
.submission-outcome p { margin-block: .5rem; }
.submission-workspace { display: grid; grid-template-columns: 17rem minmax(0, 1fr); gap: 2.5rem; align-items: start; margin-top: var(--gcds-spacing-200); }
.workspace-nav-heading { margin-top: 0; }
.workspace-body { min-width: 0; }
.submission-tasks { list-style: none; padding: 0; border-top: 1px solid #d6d9dc; }
.submission-tasks li { margin: 0; border-bottom: 1px solid #d6d9dc; }
.submission-tasks a { display: flex; flex-direction: column; padding: 1rem .75rem; gap: .45rem; line-height: 1.4; }
.submission-tasks a[aria-current='step'] { border-left: .3rem solid #26374a; padding-left: .45rem; background: #f1f2f3; font-weight: 700; }
.submission-tasks small { font-size: .9rem; color: #444; font-weight: 400; }
.review-form { border-top: 1px solid #d6d9dc; padding-top: 1.5rem; margin-top: 2rem; }
.form-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: start; gap: 1rem; }
.form-heading h3 { margin-top: 0; min-width: 0; overflow-wrap: anywhere; }
.review-incomplete { color: #a62a1e; font-weight: 700; }
.submission-attachments { margin-block: 2rem; }
.destructive-actions { border-top: 1px solid #d6d9dc; padding-top: 1.5rem; margin-top: 3rem; }
.submission-history { margin-top: 3rem; }
.submission-requests { margin-top: var(--gcds-spacing-300); }
.submitted-answers { margin-top: var(--gcds-spacing-400); }
.history-list { list-style: none; padding-left: 1.2rem; border-left: .2rem solid #d6d9dc; }
.history-list li { padding: .3rem 0 1.5rem 1rem; }
.history-list p { margin-block: .35rem; }
.information-request { padding-block: 1rem 1.5rem; border-top: 1px solid #d6d9dc; }
.sent-response { padding-left: 1.25rem; border-left: .2rem solid #b6bec6; margin-block: 1.5rem; }
.preserve-lines { white-space: pre-wrap; }
.response-editor label { font-weight: 700; display: block; }
.response-editor textarea { display: block; font: inherit; padding: .75rem; width: 100%; max-width: 45rem; box-sizing: border-box; border: 2px solid #26374a; }
.response-editor textarea:focus { outline: 3px solid #303fc3; outline-offset: 3px; }
.response-editor textarea:read-only { background: #f1f2f3; }
.submission-dialog { border: 0; border-top: .4rem solid #26374a; padding: 2rem; max-width: 38rem; width: calc(100% - 4rem); max-height: 80vh; overflow: auto; color: #222; }
.submission-dialog::backdrop { background: rgb(0 0 0 / .55); }
.submission-dialog h2 { margin-top: 0; }
.form-actions { display: flex; flex-wrap: wrap; gap: 1rem; margin-block: 1.5rem; }
@media (max-width: 55rem) {
  .submission-workspace { grid-template-columns: 1fr; gap: var(--gcds-spacing-200); }
  .workspace-nav { position: static; padding-inline-end: 0; padding-bottom: var(--gcds-spacing-100); }
  .workspace-nav-heading { display: none; }
  .submission-tasks { display: flex; flex-wrap: wrap; gap: var(--gcds-spacing-50) var(--gcds-spacing-100); border: 0; margin: 0; }
  .submission-tasks li { border: 0; }
  .submission-tasks a { flex-direction: row; flex-wrap: wrap; gap: 0 var(--gcds-spacing-100); padding: var(--gcds-spacing-100); min-block-size: 2.75rem; font: var(--gcds-font-text-small-mobile); }
  .submission-tasks a[aria-current='step'] { padding-left: var(--gcds-spacing-100); }
  .submission-tasks small { font: inherit; }
  .submission-section-nav { gap: var(--gcds-spacing-100) var(--gcds-spacing-200); margin-block: var(--gcds-spacing-300); padding-block: var(--gcds-spacing-200); font: var(--gcds-font-text-small-mobile); }
}
@media (width < 48em) {
  .submission-header .parent-record, .submission-subject, .submission-summary { font: var(--gcds-font-text-small-mobile); }
  .workspace-heading, .submission-section-heading { font: var(--gcds-heading-h3-mobile); }
  .submission-subheading, .workspace-nav-heading { font: var(--gcds-heading-h5-mobile); }
  .submission-detail-heading, .submission-document-list :deep(h3) { font: var(--gcds-heading-h6-mobile); }
}
@media (prefers-reduced-motion: no-preference) { .submission-tasks a { transition: background-color .15s; } }
</style>

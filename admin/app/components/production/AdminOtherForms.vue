<script setup lang="ts">
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { answersSchema, designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import SurveyRenderer from '../../../../shared/forms/components/SurveyRenderer.vue'
import { displayRecordId } from 'portal-portail-record-ids'
import { agencyBusinessPath, bilingualName, otherFormCategory, productionId, productionRevision } from '~/domain/production'
import type { FormRevision } from '~/domain/production'
import { statusColours, submissionStatus } from '~/domain/submission-status'
import SubmissionIndicators from '../../../../shared/components/SubmissionIndicators.vue'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; forms: FormRevision[] }>()
const { locale, localePath } = useLocale()
const label = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const path = `${agencyBusinessPath(props.agencyId)}/other-forms`
const submissionItem = z.object({
  id: productionId, revision: productionRevision, contextTitle: bilingualName,
  formId: productionId, status: submissionStatus.nullable(), submissionState: z.enum(['submitted', 'withdrawn', 'cancelled']),
  requestsPending: z.boolean(), terminal: z.boolean(), definition: designerSurveySchema, answers: answersSchema, submittedAt: z.iso.datetime(),
})
const workspace = z.object({ categories: z.array(otherFormCategory), submissions: z.array(submissionItem),
  hasMoreSubmissions: z.boolean(), programs: z.array(otherFormCategory), streams: z.array(otherFormCategory) })
const data = shallowRef<z.infer<typeof workspace>>()
const { busy, failure, run } = useAdminAction()
const formId = ref('')
const categoryId = ref('')
const categoryTitle = reactive({ en: '', fr: '' })
const audienceType = z.enum(['all', 'program', 'stream', 'agreements'])
const scope = ref<z.infer<typeof audienceType>>('all')
const scopeInput = ref('')
const limited = ref(true)
const runCount = ref('1')
const runCountChecked = ref(false)
const runCountError = computed(() => limited.value && runCountChecked.value && !parseRunLimit(runCount.value).success)
function parseRunLimit(value: string) {
  return z.string().trim().regex(/^[0-9]+$/).transform(Number).pipe(productionRevision).safeParse(value)
}
const message = ref<'category' | 'status'>()
const published = ref<number>()
const selected = shallowRef<z.infer<typeof submissionItem>>()
const dialog = useTemplateRef<HTMLDialogElement>('submissionReview')
const queueHeading = useTemplateRef<HTMLElement>('queueHeading')
const submissionsPage = ref(0)
const statusLabel = reactive({ en: '', fr: '' })
const statusColour = ref('neutral')
const statusTerminal = ref(false)
const colourLabels = {
  neutral: { en: 'Neutral', fr: 'Neutre' }, blue: { en: 'Blue', fr: 'Bleu' },
  green: { en: 'Green', fr: 'Vert' }, amber: { en: 'Amber', fr: 'Ambre' }, red: { en: 'Red', fr: 'Rouge' },
}
const stateLabels = {
  submitted: { en: 'Submitted', fr: 'Soumis' }, withdrawn: { en: 'Withdrawn', fr: 'Retiré' },
  cancelled: { en: 'Cancelled', fr: 'Annulé' },
}
const forms = computed(() => props.forms.filter(item =>
  !item.definition.questions.some(question => question.type === 'claim' || question.type === 'forecast')))
const selection = computed(() => forms.value.find(item => item.formId === formId.value))

function load() {
  return run(async () => { data.value = await adminRequest(path + '?page=' + submissionsPage.value, workspace) })
}

async function changeSubmissionPage(page: number) {
  const next = await run(() => adminRequest(path + '?page=' + page, workspace))
  if (!next) return
  data.value = next
  submissionsPage.value = page
  await nextTick()
  queueHeading.value?.focus()
}

onMounted(() => void load())

const categoryAttempt = shallowRef<z.infer<typeof otherFormCategory>>()
async function createCategory() {
  const checked = bilingualName.safeParse(categoryTitle)
  if (!checked.success) {
    failure.value = 'invalid'
    return
  }
  const prior = categoryAttempt.value
  const category = await run(async () => {
    const id = prior?.title.en === checked.data.en && prior.title.fr === checked.data.fr
      ? prior.id : await allocateAdminRecordId(props.agencyId)
    const attempt = { id, title: checked.data }
    categoryAttempt.value = attempt
    return adminRequest(path + '/categories', otherFormCategory, { method: 'POST', body: attempt })
  })
  if (!category) return
  if (data.value) data.value = { ...data.value, categories: [...data.value.categories, category] }
  categoryId.value = category.id
  categoryTitle.en = ''
  categoryTitle.fr = ''
  categoryAttempt.value = undefined
  message.value = 'category'
}

function chooseScope(event: Event) {
  const result = audienceType.safeParse(adminInput(event))
  if (result.success) {
    scope.value = result.data
    scopeInput.value = ''
  }
}

let previousCommand: { fingerprint: string; id: string } | undefined
async function publish() {
  const form = selection.value
  if (!form) return
  runCountChecked.value = true
  const limit = parseRunLimit(runCount.value)
  if (limited.value && !limit.success) return
  const numbers = scopeInput.value.trim().split(/[,\n]+/).map(number => number.trim()).filter(Boolean)
  const target = scope.value === 'all' ? { kind: 'all' }
    : scope.value === 'agreements' ? { kind: 'agreements', numbers }
      : { kind: scope.value, id: scopeInput.value }
  const body = {
    form: { formId: form.formId, revision: form.revision }, maxRuns: limited.value && limit.success ? limit.data : null,
    categoryId: categoryId.value || undefined, audience: target,
  }
  const fingerprint = JSON.stringify(body)
  const commandId = previousCommand?.fingerprint === fingerprint ? previousCommand.id : `command-${nanoid()}`
  previousCommand = { fingerprint, id: commandId }
  published.value = undefined
  const result = await run(() => adminRequest(path + '/publish', z.object({ published: z.number().int().positive() }), {
    method: 'POST', body: { ...body, commandId },
  }))
  if (result) {
    published.value = result.published
    previousCommand = undefined
  }
}

async function review(submission: z.infer<typeof submissionItem>) {
  selected.value = submission
  Object.assign(statusLabel, submission.status?.label ?? { en: '', fr: '' })
  statusColour.value = submission.status?.colour ?? 'neutral'
  statusTerminal.value = submission.status?.terminal ?? false
  await nextTick()
  dialog.value?.showModal()
}

async function saveStatus() {
  const submission = selected.value
  if (!submission) return
  const status = submissionStatus.safeParse({ label: statusLabel, colour: statusColour.value, terminal: statusTerminal.value })
  if (!status.success) return
  const result = await run(() => adminRequest(agencyBusinessPath(props.agencyId) + '/submissions/status',
    z.object({ submissionId: productionId, revision: productionRevision, status: submissionStatus }), {
      method: 'POST', body: { submissionId: submission.id, revision: submission.revision, status: status.data },
    }))
  if (!result) return
  if (data.value) data.value = { ...data.value, submissions: data.value.submissions.map(item =>
    item.id === result.submissionId ? { ...item, status: result.status, terminal: result.status.terminal } : item) }
  dialog.value?.close()
  message.value = 'status'
  await nextTick()
  queueHeading.value?.focus()
}
</script>

<template>
  <h2>{{ label('Other forms', 'Autres formulaires') }}</h2>
  <AdminRequestError :code="failure" />
  <p v-if="busy" role="status">{{ label('Working…', 'Traitement en cours…') }}</p>
  <p v-if="message" role="status">{{ message === 'category'
    ? label('Category created.', 'Catégorie créée.') : label('Status saved.', 'Statut enregistré.') }}</p>
  <gcds-button v-if="!data && !busy" :lang="locale" button-role="secondary" @gcdsClick="load">{{ label('Reload', 'Recharger') }}</gcds-button>
  <template v-if="data">
    <gcds-details :lang="locale" :details-title="label('Create a form category', 'Créer une catégorie de formulaires')">
      <form class="production-form" novalidate @submit.prevent.stop="createCategory">
        <gcds-input v-for="language in (['en', 'fr'] as const)" :key="language" :input-id="'other-category-' + language"
          :name="'other-category-' + language" :label="language === 'en' ? label('English name', 'Nom anglais') : label('French name', 'Nom français')"
          :lang="locale" :value="categoryTitle[language]" required maxlength="255" validate-on="other"
          :disabled="busy" @gcdsInput="categoryTitle[language] = adminInput($event)" />
        <gcds-button type="submit" :lang="locale" :disabled="busy">{{ label('Create category', 'Créer la catégorie') }}</gcds-button>
      </form>
    </gcds-details>
    <form class="production-form" novalidate @submit.prevent.stop="publish">
      <gcds-select select-id="other-form-select" name="other-form-select" :label="label('Form to publish', 'Formulaire à publier')"
        :lang="locale" :value="formId" required validate-on="other" :disabled="busy" @gcdsChange="formId = adminInput($event)">
        <option value="">{{ label('Select a form', 'Sélectionner un formulaire') }}</option>
        <option v-for="form in forms" :key="form.formId" :value="form.formId">{{ form.definition.title[locale] }} · {{ displayRecordId('form', form.formId) }}</option>
      </gcds-select>
      <NuxtLink v-if="selection && !busy" :to="localePath('/forms/' + selection.formId + '?agency=' + agencyId + '&view=other')">{{ label('Edit selected form', 'Modifier le formulaire sélectionné') }}</NuxtLink>
      <gcds-select select-id="other-form-category" name="other-form-category" :label="label('Category', 'Catégorie')"
        :lang="locale" :value="categoryId" validate-on="other" :disabled="busy" @gcdsChange="categoryId = adminInput($event)">
        <option value="">{{ label('No category', 'Sans catégorie') }}</option>
        <option v-for="category in data.categories" :key="category.id" :value="category.id">{{ category.title[locale] }}</option>
      </gcds-select>
      <gcds-select select-id="other-form-frequency" name="other-form-frequency" :label="label('Submission limit', 'Limite de soumissions')"
        :lang="locale" :value="limited ? 'limited' : 'unlimited'" validate-on="other" :disabled="busy" @gcdsChange="limited = adminInput($event) === 'limited'">
        <option value="limited">{{ label('Limited runs', 'Nombre limité de soumissions') }}</option>
        <option value="unlimited">{{ label('Unlimited runs', 'Nombre illimité de soumissions') }}</option>
      </gcds-select>
      <gcds-input v-if="limited" input-id="other-form-run-count" name="other-form-run-count" inputmode="numeric"
        :label="label('Number of drafts and submissions', 'Nombre de brouillons et de soumissions')"
        :error-message="runCountError ? label('Enter a whole number from 1 to 2,147,483,647.', 'Saisissez un nombre entier de 1 à 2 147 483 647.') : ''"
        :lang="locale" :value="runCount" required validate-on="other" :disabled="busy" @gcdsInput="runCount = adminInput($event)" />
      <gcds-select select-id="other-form-audience" name="other-form-audience" :label="label('Publish to', 'Publier pour')"
        :lang="locale" :value="scope" validate-on="other" :disabled="busy" @gcdsChange="chooseScope">
        <option value="all">{{ label('All published agreements', 'Toutes les ententes publiées') }}</option>
        <option value="program">{{ label('Program', 'Programme') }}</option>
        <option value="stream">{{ label('Stream', 'Volet') }}</option>
        <option value="agreements">{{ label('Agreement numbers', 'Numéros d’entente') }}</option>
      </gcds-select>
      <gcds-textarea v-if="scope === 'agreements'" textarea-id="other-form-numbers" name="other-form-numbers"
        :label="label('Agreement numbers', 'Numéros d’entente')" :hint="label('Separate numbers with a comma or a new line.', 'Séparez les numéros par une virgule ou un saut de ligne.')"
        :value="scopeInput" :lang="locale" required validate-on="other" :disabled="busy" @gcdsInput="scopeInput = adminInput($event)" />
      <gcds-select v-else-if="scope !== 'all'" :key="scope" select-id="other-form-scope" name="other-form-scope"
        :label="scope === 'program' ? label('Program', 'Programme') : label('Stream', 'Volet')"
        :value="scopeInput" :lang="locale" required validate-on="other" :disabled="busy" @gcdsChange="scopeInput = adminInput($event)">
        <option value="">{{ label('Select a destination', 'Sélectionner une destination') }}</option>
        <option v-for="item in scope === 'program' ? data.programs : data.streams" :key="item.id" :value="item.id">{{ item.title[locale] }}</option>
      </gcds-select>
      <gcds-button type="submit" :lang="locale" :disabled="busy || !selection || (scope !== 'all' && !scopeInput.trim())">
        {{ label('Publish other form', 'Publier l’autre formulaire') }}
      </gcds-button>
      <p v-if="published !== undefined" role="status">{{ label('Publications', 'Publications') }} · {{ published }}</p>
    </form>
    <h3 ref="queueHeading" tabindex="-1">{{ label('Submissions', 'Soumissions') }}</h3>
    <p v-if="!data.submissions.length">{{ label('There are no submissions.', 'Il n’y a aucune soumission.') }}</p>
    <ul v-else class="production-records">
      <li v-for="submission in data.submissions" :key="submission.id + submission.formId">
        <p>{{ submission.definition.title[locale] }} · {{ submission.contextTitle[locale] }} · {{ displayRecordId('submission', submission.id) }}</p>
        <SubmissionIndicators :state-label="stateLabels[submission.submissionState][locale]"
          :status-label="submission.status?.label[locale]" :colour="submission.status?.colour"
          :pending-label="submission.requestsPending ? label('Requests pending', 'Demandes en attente') : undefined"
          :terminal-label="submission.terminal ? label('Terminal', 'Final') : undefined" />
        <gcds-button :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="review(submission)">
          {{ label('Review submission', 'Examiner la soumission') }}
        </gcds-button>
      </li>
    </ul>
    <div v-if="submissionsPage > 0 || data.hasMoreSubmissions" class="production-actions">
      <gcds-button v-if="submissionsPage > 0" :lang="locale" button-role="secondary" :disabled="busy"
        @gcdsClick="changeSubmissionPage(submissionsPage - 1)">{{ label('Previous submissions', 'Soumissions précédentes') }}</gcds-button>
      <gcds-button v-if="data.hasMoreSubmissions" :lang="locale" button-role="secondary" :disabled="busy"
        @gcdsClick="changeSubmissionPage(submissionsPage + 1)">{{ label('Next submissions', 'Soumissions suivantes') }}</gcds-button>
    </div>
  </template>
  <dialog ref="submissionReview" aria-labelledby="submission-review-title">
    <template v-if="selected">
      <h2 id="submission-review-title">{{ selected.definition.title[locale] }}</h2>
      <p>{{ selected.contextTitle[locale] }} · {{ displayRecordId('submission', selected.id) }}</p>
      <AdminRequestError :code="failure" />
      <SurveyRenderer :definition="selected.definition" :locale="locale" :model-value="selected.answers" readonly />
      <form v-if="selected.submissionState === 'submitted'" class="production-form" novalidate @submit.prevent.stop="saveStatus">
        <gcds-input v-for="language in (['en', 'fr'] as const)" :key="language" :input-id="'submission-status-' + language"
          :name="'status-' + language" :label="language === 'en' ? label('English status label', 'Libellé du statut en anglais') : label('French status label', 'Libellé du statut en français')"
          :lang="locale" :value="statusLabel[language]" required maxlength="120" validate-on="other"
          :disabled="busy" @gcdsInput="statusLabel[language] = adminInput($event)" />
        <gcds-select select-id="submission-status-colour" name="colour" :label="label('Badge colour', 'Couleur du badge')"
          :value="statusColour" :lang="locale" validate-on="other" :disabled="busy" @gcdsChange="statusColour = adminInput($event)">
          <option v-for="colour in statusColours" :key="colour" :value="colour">{{ colourLabels[colour][locale] }}</option>
        </gcds-select>
        <gcds-select select-id="submission-status-terminal" name="terminal" :label="label('Terminal status', 'Statut final')"
          :value="String(statusTerminal)" :lang="locale" validate-on="other" :disabled="busy" @gcdsChange="statusTerminal = adminInput($event) === 'true'">
          <option value="false">{{ label('No', 'Non') }}</option>
          <option value="true">{{ label('Yes', 'Oui') }}</option>
        </gcds-select>
        <gcds-button type="submit" :lang="locale" :disabled="busy || !statusLabel.en.trim() || !statusLabel.fr.trim()">{{ label('Save status', 'Enregistrer le statut') }}</gcds-button>
      </form>
      <div class="dialog-actions">
        <gcds-button autofocus :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="dialog?.close()">{{ label('Cancel', 'Annuler') }}</gcds-button>
      </div>
    </template>
  </dialog>
</template>

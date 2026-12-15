<script setup lang="ts">
import AdminOtherFormDistribution from './AdminOtherFormDistribution.vue'
import { z } from 'zod'
import { receiptReference, receiptSummary } from '~/domain/receiptReview'
import type { ReceiptSummary } from '~/domain/receiptReview'
import { agencyBusinessPath, bilingualName, otherFormCategory } from '~/domain/production'
import type { FormRevision } from '~/domain/production'
import AdminReceiptSummary from './AdminReceiptSummary.vue'
import AdminReceiptReview from './AdminReceiptReview.vue'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; forms: FormRevision[] }>()
const { locale } = useLocale()
const label = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const path = `${agencyBusinessPath(props.agencyId)}/other-forms`
const workspace = z.object({ categories: z.array(otherFormCategory), submissions: z.array(receiptSummary),
  hasMoreSubmissions: z.boolean(), programs: z.array(otherFormCategory), streams: z.array(otherFormCategory) })
const data = shallowRef<z.infer<typeof workspace>>()
const { busy: working, failure, run } = useAdminAction()
const { busy: paging, failure: pageFailure, run: readPage } = useAdminAction()
const distributing = ref(false)
const busy = computed(() => working.value || distributing.value || paging.value)
const categoryId = ref('')
const categoryTitle = reactive({ en: '', fr: '' })
const categoryCreated = ref(false)
const statusSaved = ref(false)
const selected = shallowRef<ReceiptSummary>()
const queueHeading = useTemplateRef<HTMLElement>('queueHeading')
const submissionsPage = ref(0)
function load() {
  return run(async () => { data.value = await adminRequest(path + '?page=' + submissionsPage.value, workspace) })
}

async function changeSubmissionPage(page: number) {
  selected.value = undefined
  statusSaved.value = false
  const next = await readPage(() => adminRequest(path + '?page=' + page, workspace))
  if (next) {
    data.value = next
    submissionsPage.value = page
  }
  await nextTick()
  queueHeading.value?.focus()
}

onMounted(() => void load())

const categoryAttempt = shallowRef<z.infer<typeof otherFormCategory>>()
async function createCategory() {
  if (busy.value) return
  categoryCreated.value = false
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
  categoryCreated.value = true
}

function review(submission: ReceiptSummary) {
  statusSaved.value = false
  selected.value = submission
}

async function updateReceipt(receipt: ReceiptSummary, saved: boolean) {
  if (!data.value || selected.value?.id !== receipt.id || selected.value.revision !== receipt.revision) return
  data.value = { ...data.value, submissions: data.value.submissions.map(row => row.id === receipt.id ? receipt : row) }
  if (!saved) return
  selected.value = undefined
  statusSaved.value = true
  await nextTick()
  queueHeading.value?.focus()
}
</script>

<template>
  <h2>{{ label('Other forms', 'Autres formulaires') }}</h2>
  <AdminRequestError :code="failure" />
  <p v-if="busy" role="status">{{ label('Working…', 'Traitement en cours…') }}</p>
  <p v-if="categoryCreated" role="status">{{ label('Category created.', 'Catégorie créée.') }}</p>
  <gcds-button v-if="!data && !busy" :lang="locale" button-role="secondary" @gcdsClick="load">{{ label('Reload', 'Recharger') }}</gcds-button>
  <template v-if="data">
    <gcds-details :lang="locale" :inert="distributing" :details-title="label('Create a form category', 'Créer une catégorie de formulaires')">
      <form class="production-form" novalidate @submit.prevent.stop="createCategory">
        <gcds-input v-for="language in (['en', 'fr'] as const)" :key="language" :input-id="'other-category-' + language"
          :name="'other-category-' + language" :label="language === 'en' ? label('English name', 'Nom anglais') : label('French name', 'Nom français')"
          :lang="locale" :value="categoryTitle[language]" required maxlength="255" validate-on="other"
          :disabled="busy" @gcdsInput="categoryTitle[language] = adminInput($event)" />
        <gcds-button type="submit" :lang="locale" :disabled="busy">{{ label('Create category', 'Créer la catégorie') }}</gcds-button>
      </form>
    </gcds-details>
    <AdminOtherFormDistribution v-model:category-id="categoryId" :agency-id="agencyId" :forms="forms"
      :data="data" :disabled="working || paging" @busy="distributing = $event" />
    <h3 ref="queueHeading" tabindex="-1">{{ label('Submissions', 'Soumissions') }}</h3>
    <p v-if="statusSaved" role="status">{{ label('Status saved.', 'Statut enregistré.') }}</p>
    <AdminRequestError :code="pageFailure" />
    <gcds-button v-if="pageFailure" :lang="locale" button-role="secondary" :disabled="busy"
      @gcdsClick="changeSubmissionPage(submissionsPage)">{{ label('Reload submissions', 'Recharger les soumissions') }}</gcds-button>
    <p v-if="!data.submissions.length">{{ label('There are no submissions.', 'Il n’y a aucune soumission.') }}</p>
    <ul v-else class="production-records">
      <li v-for="submission in data.submissions" :key="submission.id">
        <AdminReceiptSummary :receipt="submission" />
        <p>{{ submission.itemCount === 1 ? submission.firstTitle[locale] : submission.itemCount + ' questionnaires' }}</p>
        <gcds-button :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="review(submission)">
          {{ label('Review submission', 'Examiner la soumission') }} {{ receiptReference(submission) }}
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
  <AdminReceiptReview v-if="selected" :agency-id="agencyId" :receipt="selected"
    @dismiss="selected = undefined" @reload="changeSubmissionPage(submissionsPage)" @update="updateReceipt" />
</template>

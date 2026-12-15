<script setup lang="ts">
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { readApiError } from 'gcs-common-api-errors'
import { displayRecordId } from 'portal-portail-record-ids'
import { distributionAudience, distributionReview, parseAudience } from '~/domain/otherFormDistribution'
import type { DistributionAudience, distributionCommand } from '~/domain/otherFormDistribution'
import { agencyBusinessPath, productionRevision } from '~/domain/production'
import type { FormRevision, otherFormCategory } from '~/domain/production'
import { distributionCopy } from '~/locales/otherFormDistribution'
import { productionCopy } from '~/locales/production'
import AdminRequestError from './AdminRequestError.vue'

type Option = z.infer<typeof otherFormCategory>
type Pending = {
  command: z.infer<typeof distributionCommand>
  recipients: z.infer<typeof distributionReview>['recipients']
  title: Option['title']
  category?: Option['title']
}
const props = defineProps<{
  agencyId: string; forms: FormRevision[]; disabled: boolean
  data: { categories: Option[]; programs: Option[]; streams: Option[] }
}>()
const categoryId = defineModel<string>('categoryId', { required: true })
const emit = defineEmits<{ busy: [value: boolean] }>()
const { locale, localePath, t } = useLocale()
const copy = computed(() => distributionCopy[locale.value])
const common = computed(() => productionCopy[locale.value])
const label = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const path = agencyBusinessPath(props.agencyId) + '/other-forms'
const { busy: saving, failure, run } = useAdminAction()
const busy = computed(() => props.disabled || saving.value)
watch(saving, value => emit('busy', value), { flush: 'sync' })
const formId = ref('')
const forms = computed(() => props.forms.filter(item =>
  !item.definition.questions.some(question => question.type === 'claim' || question.type === 'forecast')))
const selection = computed(() => forms.value.find(item => item.formId === formId.value))
const scope = ref<DistributionAudience['kind']>('all')
const listed = computed(() => scope.value === 'agreements' || scope.value === 'records')
const scopeInput = ref('')
const limited = ref(true)
const runCount = ref('1')
const checked = ref(false)
const limit = computed(() => z.string().trim().regex(/^[0-9]+$/).transform(Number).pipe(productionRevision).safeParse(runCount.value))
const runCountError = computed(() => limited.value && checked.value && !limit.value.success)
const invalidReferences = ref(false)
const collision = ref(false)
const published = ref<number>()
const pending = shallowRef<Pending>()
const retries = shallowReactive(new Map<string, Pending>())
const audience = computed(() => parseAudience(scope.value, scopeInput.value))
const request = computed(() => {
  const form = selection.value
  if (!form || !audience.value || limited.value && !limit.value.success) return
  return {
    form: { formId: form.formId, revision: form.revision },
    maxRuns: limited.value && limit.value.success ? limit.value.data : null,
    categoryId: categoryId.value || undefined, audience: audience.value,
  }
})
const selectionKey = computed(() => JSON.stringify(request.value))
const uncertain = computed(() => retries.has(selectionKey.value))
const reviewDialog = useTemplateRef<HTMLDialogElement>('reviewDialog')
const opener = useTemplateRef<HTMLElement>('opener')
const limitControl = useTemplateRef<HTMLElement>('limitControl')
const references = useTemplateRef<HTMLElement>('references')
const confirmation = useTemplateRef<HTMLElement>('confirmation')
const feedback = useTemplateRef<HTMLElement>('feedback')
const warning = useTemplateRef<HTMLElement>('warning')

watch([formId, categoryId, scope, scopeInput, limited, runCount], () => {
  published.value = undefined
  failure.value = undefined
  collision.value = invalidReferences.value = false
})
watch(selectionKey, () => {
  reviewDialog.value?.close()
  pending.value = undefined
})

function chooseScope(event: Event) {
  const value = adminInput(event)
  const kind = distributionAudience.options.find(option => option.shape.kind.value === value)?.shape.kind.value
  if (!kind || kind === scope.value) return
  scope.value = kind
  scopeInput.value = ''
}

async function prepare() {
  const form = selection.value
  if (!form || busy.value || failure.value === 'publicationReviewRequired') return
  checked.value = true
  if (runCountError.value) return limitControl.value?.focus()
  const body = request.value
  if (!body) {
    invalidReferences.value = true
    await nextTick()
    return references.value?.focus()
  }
  const key = selectionKey.value
  const retry = retries.get(key)
  if (retry) {
    pending.value = retry
    await nextTick()
    return reviewDialog.value?.showModal()
  }
  published.value = undefined
  collision.value = false
  const review = await run(async () => {
    try {
      return await adminRequest(path + '/review', distributionReview, { method: 'POST', body })
    } catch (error) {
      collision.value = readApiError(error).data?.code === 'AGREEMENT_FORM_IN_USE'
      throw error
    }
  })
  if (key !== selectionKey.value) {
    failure.value = undefined
    return
  }
  if (!review) {
    await nextTick()
    return feedback.value?.focus()
  }
  pending.value = {
    command: { ...body, reviewToken: review.reviewToken, commandId: 'command-' + nanoid() },
    recipients: review.recipients, title: form.definition.title,
    category: props.data.categories.find(item => item.id === body.categoryId)?.title,
  }
  await nextTick()
  reviewDialog.value?.showModal()
}

function dismiss() {
  if (busy.value) return
  reviewDialog.value?.close()
  pending.value = undefined
  opener.value?.focus()
}

async function confirm() {
  if (busy.value || !pending.value) return
  const key = selectionKey.value
  const attempt = pending.value
  const body = attempt.command
  const result = await run(() => adminRequest(path + '/publish', z.object({ published: productionRevision }), { method: 'POST', body }))
  if (failure.value === 'unavailable') retries.set(key, attempt)
  else retries.delete(key)
  if (key !== selectionKey.value) return
  if (uncertain.value) {
    await nextTick()
    return warning.value?.focus()
  }
  reviewDialog.value?.close()
  pending.value = undefined
  published.value = result?.published
  await nextTick()
  if (result) confirmation.value?.focus()
  else feedback.value?.focus()
}
</script>

<template>
  <form class="production-form" novalidate @submit.prevent.stop="prepare" :aria-busy="busy" :inert="busy">
    <gcds-select select-id="other-form-select" name="other-form-select" :label="label('Form to publish', 'Formulaire à publier')"
      :lang="locale" :value="formId" required validate-on="other" :disabled="busy" @gcdsChange="formId = adminInput($event)">
      <option value="">{{ label('Select a form', 'Sélectionner un formulaire') }}</option>
      <option v-for="form in forms" :key="form.formId" :value="form.formId">{{ form.definition.title[locale] }} · {{ displayRecordId('form', form.formId) }}</option>
    </gcds-select>
    <NuxtLink v-if="selection && !busy" :to="localePath('/forms/' + selection.formId + '?agency=' + agencyId + '&view=other')">{{ label('Edit selected form', 'Modifier le formulaire sélectionné') }}</NuxtLink>
    <gcds-select :key="data.categories.length" select-id="other-form-category" name="other-form-category" :label="copy.category"
      :lang="locale" :value="categoryId" validate-on="other" :disabled="busy" @gcdsChange="categoryId = adminInput($event)">
      <option value="">{{ copy.noCategory }}</option>
      <option v-for="category in data.categories" :key="category.id" :value="category.id">{{ category.title[locale] }}</option>
    </gcds-select>
    <gcds-select select-id="other-form-frequency" name="other-form-frequency" :label="copy.limit"
      :lang="locale" :value="limited ? 'limited' : 'unlimited'" validate-on="other" :disabled="busy" @gcdsChange="limited = adminInput($event) === 'limited'">
      <option value="limited">{{ label('Limited runs', 'Nombre limité de soumissions') }}</option>
      <option value="unlimited">{{ copy.unlimited }}</option>
    </gcds-select>
    <gcds-input v-if="limited" ref="limitControl" input-id="other-form-run-count" name="other-form-run-count" inputmode="numeric"
      :label="label('Number of drafts and submissions', 'Nombre de brouillons et de soumissions')"
      :error-message="runCountError ? label('Enter a whole number from 1 to 2,147,483,647.', 'Saisissez un nombre entier de 1 à 2 147 483 647.') : ''"
      :lang="locale" :value="runCount" required validate-on="other" :disabled="busy" @gcdsInput="runCount = adminInput($event)" />
    <gcds-select select-id="other-form-audience" name="other-form-audience" :label="label('Publish to', 'Publier pour')"
      :lang="locale" :value="scope" validate-on="other" :disabled="busy" @gcdsChange="chooseScope">
      <option value="all">{{ label('All published agreements', 'Toutes les ententes publiées') }}</option>
      <option value="program">{{ label('Program', 'Programme') }}</option>
      <option value="stream">{{ label('Stream', 'Volet') }}</option>
      <option value="agreements">{{ copy.numbers }}</option>
      <option value="records">{{ copy.ids }}</option>
    </gcds-select>
    <gcds-textarea v-if="listed" ref="references" :key="scope" textarea-id="other-form-numbers" name="other-form-numbers"
      :label="scope === 'records' ? copy.ids : copy.numbers" :hint="scope === 'records' ? copy.idHint : copy.numberHint"
      :error-message="invalidReferences ? copy.invalidReferences : ''" :value="scopeInput" :lang="locale" required validate-on="other"
      :disabled="busy" @gcdsInput="scopeInput = adminInput($event)" />
    <gcds-select v-else-if="scope !== 'all'" :key="scope" select-id="other-form-scope" name="other-form-scope"
      :label="scope === 'program' ? label('Program', 'Programme') : label('Stream', 'Volet')"
      :value="scopeInput" :lang="locale" required validate-on="other" :disabled="busy" @gcdsChange="scopeInput = adminInput($event)">
      <option value="">{{ label('Select a destination', 'Sélectionner une destination') }}</option>
      <option v-for="item in scope === 'program' ? data.programs : data.streams" :key="item.id" :value="item.id">{{ item.title[locale] }}</option>
    </gcds-select>
    <div v-if="failure && !uncertain" ref="feedback" tabindex="-1">
      <p v-if="failure === 'conflict'" role="alert">{{ copy.changed }}</p>
      <p v-else-if="collision" role="alert">{{ copy.collision }}</p>
      <p v-else-if="failure === 'invalid'" role="alert">{{ listed ? copy.unknown : copy.none }}</p>
      <AdminRequestError v-else :code="failure" />
    </div>
    <p v-if="uncertain && !pending" role="status">{{ copy.uncertain }}</p>
    <gcds-button ref="opener" type="submit" :lang="locale" :disabled="busy || failure === 'publicationReviewRequired' || !selection || (scope !== 'all' && !scopeInput.trim())">
      {{ uncertain ? common.retryPublication : copy.publish }}
    </gcds-button>
    <p v-if="published !== undefined" ref="confirmation" tabindex="-1" role="status">{{ copy.publications }} · {{ published }}</p>
  </form>
  <dialog ref="reviewDialog" aria-labelledby="other-review-title" @cancel.prevent="dismiss">
    <template v-if="pending">
      <div class="review-content">
        <h2 id="other-review-title" tabindex="-1" autofocus>{{ copy.title }}</h2>
        <dl class="production-meta">
          <dt>{{ t('forms') }}</dt>
          <dd>{{ pending.title[locale] }} · <span class="reference">{{ displayRecordId('form', pending.command.form.formId) }}</span> · <span class="reference">{{ common.revision }} {{ pending.command.form.revision }}</span></dd>
          <dt>{{ copy.category }}</dt><dd>{{ pending.category?.[locale] ?? copy.noCategory }}</dd>
          <dt>{{ copy.limit }}</dt><dd>{{ pending.command.maxRuns ?? copy.unlimited }}</dd>
        </dl>
        <h3>{{ copy.recipients }} ({{ pending.recipients.length }})</h3>
        <ul class="production-records">
          <li v-for="item in pending.recipients" :key="item.recordId + '/' + item.organizationId">
            {{ item.organizationName }} · <span class="reference">{{ displayRecordId('organization', item.organizationId) }}</span><br>
            <strong>{{ item.title[locale] }}</strong><br>
            {{ copy.id }} · <span class="reference">{{ displayRecordId('record', item.recordId) }}</span>
            <template v-if="item.number"><br>{{ common.agreementNumber }} · {{ item.number }}</template>
          </li>
        </ul>
      </div>
      <p v-if="uncertain" ref="warning" role="alert" tabindex="-1">{{ copy.uncertain }}</p>
      <div class="dialog-actions">
        <gcds-button type="button" :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="dismiss">
          {{ uncertain ? copy.close : t('cancel') }}
        </gcds-button>
        <gcds-button type="button" :lang="locale" :disabled="busy" @gcdsClick="confirm">
          {{ uncertain ? common.retryPublication : copy.confirm }}
        </gcds-button>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
.reference { display: inline-block; max-inline-size: 100%; overflow-wrap: anywhere; }
@media (width < 36rem) {
  .production-meta { display: block; margin-block: var(--gcds-spacing-100); }
  .production-meta dt, .production-meta dd { display: inline; }
  .production-meta dt::after { content: ' · '; }
  .production-meta dd::after { content: ''; display: block; margin-block-end: var(--gcds-spacing-100); }
  .review-content h3, .production-records { margin-block: var(--gcds-spacing-100); }
  .production-records li:first-child { margin-block-start: 0; }
  .dialog-actions { margin-block-start: var(--gcds-spacing-200); }
}
@media (min-height: 30rem) {
  dialog[open] { display: flex; flex-direction: column; }
  .review-content { overflow-y: auto; min-block-size: 0; }
  .dialog-actions { flex-shrink: 0; }
}
</style>

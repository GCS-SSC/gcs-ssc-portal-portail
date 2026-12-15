<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import { agencyInputSchema } from '../../../shared/agency'
import { agencyEntry } from '~/domain/production'
import type { AgencyEntry } from '~/domain/production'
import { productionCopy } from '~/locales/production'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agency?: AgencyEntry }>()
const emit = defineEmits<{ saved: [agency: AgencyEntry] }>()
const { locale, localePath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const router = useRouter()
const { busy, failure, run } = useAdminAction()
const original = {
  acronym: props.agency?.acronym ?? '', en: props.agency?.name.en ?? '', fr: props.agency?.name.fr ?? '',
  source: props.agency?.source ?? 'manual',
}
const draft = reactive<Record<keyof typeof original, string>>({ ...original })
const fields = [
  { key: 'acronym', label: 'agencyAcronym', name: 'agencyAcronym', limit: 24 },
  { key: 'en', label: 'agencyNameEn', name: 'agencyEn', limit: 255 },
  { key: 'fr', label: 'agencyNameFr', name: 'agencyFr', limit: 255 },
] as const
const dirty = computed(() => draft.source !== original.source || fields.some(({ key }) => draft[key] !== original[key]))
const { resolveDiscard } = useApplicationDiscard(dirty, busy)
const showValidation = ref(false)
const validation = computed(() => agencyInputSchema.safeParse({
  acronym: draft.acronym, name: { en: draft.en, fr: draft.fr }, source: draft.source,
}))
const invalid = computed(() => {
  if (!showValidation.value || validation.value.success) return []
  return validation.value.error.issues.map(issue => String(issue.path.at(-1)))
})
const feedback = computed(() => invalid.value.length ? 'invalid' : failure.value)
const form = useTemplateRef<HTMLFormElement>('form')
const error = useTemplateRef<HTMLElement>('error')

function cancel() {
  if (busy.value) return
  Object.assign(draft, original)
  void router.push(localePath('/access'))
}

defineExpose({ cancel })

async function save() {
  if (busy.value) return
  const parsed = validation.value
  showValidation.value = !parsed.success
  if (!parsed.success) {
    failure.value = undefined
    await nextTick()
    form.value?.querySelector('[input-id="access-agency-' + invalid.value[0] + '"]')?.shadowRoot?.querySelector('input')?.focus()
    return
  }
  const saved = await run(() => props.agency
    ? adminRequest('/v1/access/agencies/' + props.agency.id, agencyEntry, {
        method: 'PUT', body: {
          acronym: parsed.data.acronym, name: parsed.data.name,
          expected: { acronym: original.acronym, name: { en: original.en, fr: original.fr } },
        },
      })
    : adminRequest('/v1/access/agencies', agencyEntry, { method: 'POST', body: parsed.data }))
  if (!saved) {
    await nextTick()
    error.value?.focus()
    return
  }
  Object.assign(draft, original)
  emit('saved', saved)
}
</script>

<template>
  <form ref="form" class="production-form" novalidate @submit.prevent.stop="save" @keydown.esc.prevent="cancel">
    <div v-if="feedback" ref="error" tabindex="-1" role="alert"><AdminRequestError :code="feedback" /></div>
    <p v-if="agency">{{ copy.agencyType }} · {{ copy[agency.source] }} · <span class="reference">{{ displayRecordId('agency', agency.id) }}</span></p>
    <gcds-input v-for="field in fields" :key="field.key" :input-id="'access-agency-' + field.key" :name="field.name"
      :label="copy[field.label]" :lang="locale" required :maxlength="field.limit" :readonly="busy" validate-on="other"
      :error-message="invalid.includes(field.key) ? (field.key === 'acronym' ? copy.agencyAcronymError : copy.agencyNameError) : ''"
      :value="draft[field.key]" @gcdsInput="draft[field.key] = adminInput($event)" />
    <gcds-select v-if="!agency" select-id="access-agency-source" name="agencySource" :label="copy.agencyType" :lang="locale"
      :value="draft.source" :required="!busy" :disabled="busy" validate-on="other" @gcdsChange="draft.source = adminInput($event)">
      <option value="manual">{{ copy.manual }}</option>
      <option value="connected">{{ copy.connected }}</option>
    </gcds-select>
    <div class="agency-actions">
      <gcds-button type="submit" :lang="locale" :disabled="busy">{{ agency ? copy.saveAgency : copy.createAgency }}</gcds-button>
      <a :href="localePath('/access')" @click.exact.prevent="cancel">{{ t('cancel') }}</a>
    </div>
  </form>
  <dialog ref="discardDialog" aria-labelledby="agency-discard-title" @cancel.prevent="resolveDiscard(false)">
    <h2 id="agency-discard-title">{{ t('discardTitle') }}</h2>
    <p>{{ t('discardDescription') }}</p>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="resolveDiscard(true)">{{ t('discardConfirm') }}</gcds-button>
    </div>
  </dialog>
</template>

<style scoped>
.reference { display: inline-block; max-inline-size: 100%; overflow-wrap: anywhere; }
.agency-actions { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: var(--gcds-spacing-200); }
.agency-actions a { display: inline-flex; align-items: center; min-block-size: 44px; }
</style>

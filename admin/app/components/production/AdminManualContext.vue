<script setup lang="ts">
import { displayRecordId, readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { agencyBusinessPath, businessContext, productionRevision } from '~/domain/production'
import type { ContextRevision } from '~/domain/production'
import type { FundingRecord } from '~/domain/agencyFunding'
import { productionCopy } from '~/locales/production'
import { fundingCopy } from '~/locales/funding'

const props = defineProps<{
  agencyId: string
  record: Readonly<FundingRecord>
  stream: Readonly<FundingRecord>
  current?: ContextRevision
}>()
const emit = defineEmits<{ saved: [context: ContextRevision] }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const saved = ref(false)
const draft = reactive({ opensAt: '', closesAt: '', proponentIds: '', agreementNumber: '' })
const fields = ['opensAt', 'closesAt', 'proponentIds'] as const
watch(() => props.current?.revision, () => {
  draft.agreementNumber = props.current?.context.kind === 'agreement' ? props.current.context.agreementNumber ?? '' : ''
  draft.opensAt = props.current?.context.opensAt ?? ''
  draft.closesAt = props.current?.context.closesAt ?? ''
  draft.proponentIds = props.current?.context.proponentIds.map(id => displayRecordId('proponent', id)).join(', ') ?? ''
}, { immediate: true })

async function submit() {
  saved.value = false
  const prior = props.current?.context
  const context = businessContext.safeParse({
    kind: props.record.kind, title: props.record.title, streamId: props.stream.id,
    opensAt: draft.opensAt.trim(), closesAt: draft.closesAt.trim(),
    proponentIds: draft.proponentIds.split(',').map(value => value.trim()).filter(Boolean).map(value => readRouteId('proponent', value)),
    agreementNumber: props.record.kind === 'agreement' ? draft.agreementNumber.trim() || undefined : undefined,
    financial: prior?.kind === 'agreement' ? prior.financial : undefined,
    information: prior?.kind === 'opportunity' ? prior.information : undefined,
  })
  if (!context.success) {
    failure.value = 'invalid'
    return
  }
  const result = await run(() => adminRequest(
    `${agencyBusinessPath(props.agencyId)}/contexts/${encodeURIComponent(props.record.id)}`,
    z.object({ contextId: z.string(), revision: productionRevision, context: businessContext }),
    { method: 'PUT', body: { expectedRevision: props.current?.revision ?? 0, context: context.data } },
  ))
  if (!result) return
  emit('saved', { ...result, connectionId: null })
  saved.value = true
}
</script>

<template>
  <gcds-details :details-title="copy.configureContext" :lang="locale">
    <form class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="submit">
      <p>{{ funding.kinds.stream }} · {{ stream.title[locale] }}</p>
      <AdminRequestError :code="failure" />
      <p v-if="saved" role="status">{{ copy.contextSaved }}</p>
      <gcds-input v-if="record.kind === 'agreement'" input-id="agreement-number" name="agreement-number"
        :label="locale === 'fr' ? 'Numéro d’entente' : 'Agreement number'" :value="draft.agreementNumber"
        :lang="locale" validate-on="other" :disabled="busy" @gcdsInput="draft.agreementNumber = adminInput($event)" />
      <gcds-input v-for="field in fields" :key="field" :input-id="`context-${field}`" :name="field"
        :label="copy[field]" :required="field !== 'proponentIds' || record.kind === 'agreement'"
        :hint="field === 'proponentIds' ? copy.proponentHint : copy.dateHint"
        :value="draft[field]" :lang="locale" validate-on="other" :disabled="busy" @gcdsInput="draft[field] = adminInput($event)" />
      <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.saveContext }}</gcds-button></div>
    </form>
  </gcds-details>
</template>

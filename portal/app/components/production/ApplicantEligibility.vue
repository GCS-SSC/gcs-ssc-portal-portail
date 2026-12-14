<script setup lang="ts">
import { recordPath } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'

const props = withDefaults(defineProps<{ publication: ApplicantPublication; eligible?: boolean; pending: boolean }>(), { eligible: undefined })
const emit = defineEmits<{ answer: [eligible: boolean] }>()
const { t, locale, portalPath } = usePortalLocale()
const choice = ref(props.eligible)
const stopped = ref(props.eligible === false)
const missing = ref(false)
const radios = useTemplateRef<HTMLElement>('radios')
const message = useTemplateRef<HTMLElement>('message')
const query = computed(() => ({ organization: props.publication.organizationId, agency: props.publication.agencyId }))

async function focusQuestion() {
  await nextTick()
  const root = radios.value?.shadowRoot
  const target = root?.querySelector<HTMLInputElement>('input:checked') ?? root?.querySelector<HTMLInputElement>('input[type="radio"]')
  target?.focus()
}

async function proceed() {
  if (choice.value === undefined) {
    missing.value = true
    return focusQuestion()
  }
  stopped.value = !choice.value
  emit('answer', choice.value)
  await nextTick()
  message.value?.focus()
}

function select(value: string) {
  choice.value = value === 'yes'
  missing.value = false
  if (props.eligible && !choice.value) void proceed()
}

function change() {
  stopped.value = false
  void focusQuestion()
}
</script>

<template>
  <section class="eligibility">
    <h2>{{ t('Eligibility', 'Admissibilité') }}</h2>
    <p class="criteria">{{ publication.context.information?.eligibility?.[locale] }}</p>
    <template v-if="stopped">
      <p ref="message" tabindex="-1" role="status">{{ t('You cannot continue because you do not meet the eligibility criteria.', 'Vous ne pouvez pas continuer, car vous ne remplissez pas les critères d’admissibilité.') }}</p>
      <gcds-button :lang="locale" type="button" :disabled="pending" @gcdsClick="change">{{ t('Change answer', 'Modifier la réponse') }}</gcds-button>
    </template>
    <template v-else>
      <gcds-radios ref="radios" name="eligibility" :lang="locale" required validate-on="other" :disabled="pending"
        :legend="t('Do you meet these eligibility criteria?', 'Remplissez-vous ces critères d’admissibilité?')"
        :error-message="missing ? t('Select Yes or No.', 'Sélectionnez Oui ou Non.') : ''"
        :value="choice === undefined ? '' : choice ? 'yes' : 'no'"
        :options="JSON.stringify([{ id: 'eligible-yes', value: 'yes', label: t('Yes', 'Oui'), checked: choice === true }, { id: 'eligible-no', value: 'no', label: t('No', 'Non'), checked: choice === false }])"
        @gcdsChange="select($event.detail)" />
      <gcds-button :lang="locale" type="button" :disabled="pending" @gcdsClick="proceed">{{ t('Continue', 'Continuer') }}</gcds-button>
    </template>
    <div class="funding-actions">
      <NuxtLink :to="portalPath(recordPath(publication), query)">{{ t('Return to opportunity', 'Retour à la possibilité de financement') }}</NuxtLink>
      <NuxtLink :to="portalPath('/funding', { organization: query.organization })">{{ t('Back to funding opportunities', 'Retour aux possibilités de financement') }}</NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.eligibility { overflow-wrap: anywhere; }
.criteria { white-space: pre-wrap; max-width: 70ch; }
</style>

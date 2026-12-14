<script setup lang="ts">
import SurveyCurrencyInput from '../../../../shared/forms/components/SurveyCurrencyInput.vue'
import { formatMoney } from '@gcs-ssc-portal-portail/forms/money'
import { applicationCheckErrors } from '../../../../shared/applicationChecks'
import type { ApplicationChecks } from '../../../../shared/applicationChecks'
import { applicationDetails } from '~/domain/application-editor'
import type { ApplicantPublication } from '~/domain/applicant-business'

const props = defineProps<{
  checks: ApplicationChecks
  information?: ApplicantPublication['context']['information']
  statement?: string
  readonly?: boolean
  amount?: string
  invalidAmount?: boolean
  showErrors?: boolean
}>()
const emit = defineEmits<{ change: [checks: ApplicationChecks]; amount: [value: string]; edit: [] }>()
const { t, locale } = usePortalLocale()
const errors = computed(() => applicationCheckErrors(props.checks, props.information ?? {}))
const fields = ['legalName', 'organizationType', 'registeredAddress'] as const
const confirmationRevision = ref(0)
function changeOrganization(field: typeof fields[number], value: string) {
  if (props.checks.confirmed) confirmationRevision.value++
  emit('change', applicationDetails(props.checks, field, value))
}
const labels = computed(() => ({
  legalName: t('Legal name', 'Dénomination sociale'),
  organizationType: t('Organization type', 'Type d’organisation'),
  registeredAddress: t('Registered address', 'Adresse enregistrée'),
  spendingLocation: t('Where will the funding be spent?', 'Où les fonds seront-ils dépensés?'),
  confirmed: t('Organization details confirmed', 'Renseignements sur l’organisation confirmés'),
  amountCents: t('Amount requested (CAD)', 'Montant demandé (CAD)'),
}))
const yesNo = (value?: boolean) => value ? t('Yes', 'Oui') : t('No', 'Non')
const money = (value: number) => formatMoney((value / 100).toFixed(2), locale.value)
const range = computed(() => {
  const { minimumCents, maximumCents } = props.information ?? {}
  return [
    minimumCents === undefined ? '' : t('Minimum ', 'Minimum de ') + money(minimumCents),
    maximumCents === undefined ? '' : t('Maximum ', 'Maximum de ') + money(maximumCents),
  ].filter(Boolean).join(' · ')
})
function error(field: keyof ApplicationChecks) {
  if (field === 'amountCents' && props.invalidAmount) return t('Enter a valid amount in dollars and cents.', 'Entrez un montant valide en dollars et en cents.')
  if (!props.showErrors || !errors.value[field]) return ''
  if (errors.value[field] === 'range') return t('Enter an amount within the funding range.', 'Entrez un montant dans la fourchette de financement.')
  return field === 'confirmed' ? t('Confirm the organization details.', 'Confirmez les renseignements sur l’organisation.')
    : t('Complete this field.', 'Remplissez ce champ.')
}
</script>

<template>
  <section class="checks">
    <h3>{{ t('Eligibility', 'Admissibilité') }}</h3>
    <p class="statement">{{ statement }}</p>
    <p>{{ t('Do you meet these eligibility criteria?', 'Remplissez-vous ces critères d’admissibilité?') }} <strong>{{ yesNo(checks.eligible) }}</strong></p>
    <gcds-button v-if="!readonly" :lang="locale" type="button" button-role="secondary" @gcdsClick="emit('edit')">{{ t('Change answer', 'Modifier la réponse') }}</gcds-button>
    <h3>{{ t('Required checks', 'Vérifications obligatoires') }}</h3>
    <dl v-if="readonly">
      <template v-for="(label, field) in labels" :key="field">
        <dt>{{ label }}</dt>
        <dd>{{ field === 'confirmed' ? yesNo(checks.confirmed) : field === 'amountCents' && checks.amountCents !== undefined ? money(checks.amountCents) : checks[field] || '—' }}</dd>
      </template>
    </dl>
    <template v-else>
      <p>{{ t('We use these details to verify your organization and assess your funding request. The legal name comes from your organization profile. Changes apply only to this application.', 'Ces renseignements servent à vérifier votre organisation et à évaluer votre demande de financement. La dénomination sociale provient du profil de votre organisation. Les modifications s’appliquent uniquement à cette demande.') }}</p>
      <gcds-input v-for="field in fields" :key="field" :lang="locale" :input-id="field" :name="field" :label="labels[field]"
        required validate-on="other" :value="checks[field] ?? ''" :error-message="error(field)"
        @gcdsInput="changeOrganization(field, $event.detail)" />
      <gcds-checkboxes :key="confirmationRevision" name="confirm-organization" :lang="locale" required validate-on="other"
        :legend="t('Confirm organization details', 'Confirmer les renseignements sur l’organisation')" :error-message="error('confirmed')"
        :options="JSON.stringify([{ id: 'confirmed', value: 'confirmed', checked: !!checks.confirmed, label: t('I confirm these details are correct.', 'Je confirme que ces renseignements sont exacts.') }])"
        @gcdsChange="emit('change', { ...checks, confirmed: $event.detail?.includes('confirmed') ?? false })" />
      <SurveyCurrencyInput :locale="locale" field-id="requested-amount" :label="labels.amountCents" :hint="range" required
        :value="amount ?? ''" :error="error('amountCents')" @change="emit('amount', $event)" />
      <gcds-input :lang="locale" input-id="spending-location" name="spendingLocation" :label="labels.spendingLocation"
        required validate-on="other" :value="checks.spendingLocation ?? ''" :error-message="error('spendingLocation')"
        @gcdsInput="emit('change', applicationDetails(checks, 'spendingLocation', $event.detail))" />
    </template>
  </section>
</template>

<style scoped>
.checks { max-width: 70ch; overflow-wrap: anywhere; }
.statement { white-space: pre-wrap; }
dt { font-weight: 700; }
dd { margin: 0 0 1rem; }
gcds-input, gcds-checkboxes { display: block; margin-block: 1rem; }
</style>

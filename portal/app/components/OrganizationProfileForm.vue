<script setup lang="ts">
import type { Organization } from '~/domain/models'
const props = defineProps<{ initial?: Organization; creating?: boolean }>()
const emit = defineEmits<{ save: [profile: Pick<Organization, 'name' | 'registrationNumber' | 'address'>] }>()
const { locale } = useLocale()
const text = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const nameEn = ref('')
const nameFr = ref('')
const registrationNumber = ref('')
const address = ref('')
const attempted = ref(false)
const errorSummary = ref<HTMLElement | null>(null)
const errors = computed(() => attempted.value ? Object.fromEntries([
  ['#organization-name-en-field', nameEn.value.trim() ? '' : text('Enter the English name.', 'Entrez le nom anglais.')],
  ['#organization-name-fr-field', nameFr.value.trim() ? '' : text('Enter the French name.', 'Entrez le nom français.')],
  ['#organization-registration-field', registrationNumber.value.trim() ? '' : text('Enter the registration number.', 'Entrez le numéro d’enregistrement.')],
  ['#organization-address-field', address.value.trim() ? '' : text('Enter the mailing address.', 'Entrez l’adresse postale.')],
].filter(([, message]) => message)) : {})
watch(() => props.initial?.id, () => {
  const initial = props.initial
  nameEn.value = initial?.name.en ?? ''
  nameFr.value = initial?.name.fr ?? ''
  registrationNumber.value = initial?.registrationNumber ?? ''
  address.value = initial?.address ?? ''
  attempted.value = false
}, { immediate: true })
function value(event: Event) { return event instanceof CustomEvent && typeof event.detail === 'string' ? event.detail : '' }
async function save() {
  attempted.value = true
  if (Object.keys(errors.value).length) { await nextTick(); errorSummary.value?.focus(); return }
  emit('save', { name: { en: nameEn.value.trim(), fr: nameFr.value.trim() }, registrationNumber: registrationNumber.value.trim(), address: address.value.trim() })
}
</script>
<template>
  <form class="portal-form" novalidate @submit.prevent="save">
    <gcds-error-summary v-if="Object.keys(errors).length" ref="errorSummary" tabindex="-1" role="group" :aria-label="text('Complete the organization fields', 'Remplissez les champs de l’organisation')" :heading="text('Complete the organization fields', 'Remplissez les champs de l’organisation')" :error-links="JSON.stringify(errors)" :listen="false" :lang="locale" />
    <gcds-input :lang="locale" id="organization-name-en-field" input-id="organization-name-en" name="name-en" :label="text('Organization name in English', 'Nom de l’organisation en anglais')" :value="nameEn" required validate-on="other" :error-message="attempted && !nameEn.trim() ? text('Enter the English name.', 'Entrez le nom anglais.') : ''" @gcdsInput="nameEn = value($event)" />
    <gcds-input :lang="locale" id="organization-name-fr-field" input-id="organization-name-fr" name="name-fr" :label="text('Organization name in French', 'Nom de l’organisation en français')" :value="nameFr" required validate-on="other" :error-message="attempted && !nameFr.trim() ? text('Enter the French name.', 'Entrez le nom français.') : ''" @gcdsInput="nameFr = value($event)" />
    <gcds-input :lang="locale" id="organization-registration-field" input-id="organization-registration" name="registration" :label="text('Registration number', 'Numéro d’enregistrement')" :value="registrationNumber" :hint="text('Use fictional information for this demo.', 'Utilisez des renseignements fictifs pour cette démo.')" required validate-on="other" :error-message="attempted && !registrationNumber.trim() ? text('Enter the registration number.', 'Entrez le numéro d’enregistrement.') : ''" @gcdsInput="registrationNumber = value($event)" />
    <gcds-input :lang="locale" id="organization-address-field" input-id="organization-address" name="address" :label="text('Mailing address', 'Adresse postale')" :value="address" required validate-on="other" :error-message="attempted && !address.trim() ? text('Enter the mailing address.', 'Entrez l’adresse postale.') : ''" @gcdsInput="address = value($event)" />
    <div class="form-actions"><gcds-button type="submit">{{ creating ? text('Create organization', 'Créer l’organisation') : text('Save profile', 'Enregistrer le profil') }}</gcds-button></div>
  </form>
</template>

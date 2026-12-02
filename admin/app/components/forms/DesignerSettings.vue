<script setup lang="ts">
import { computed, ref } from 'vue'
import { DesignerSettings } from '@gcs-ssc-portal-portail/forms/components'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'

const props = defineProps<{ definition: SurveyDefinition; locale: 'en' | 'fr' }>()
const emit = defineEmits<{ 'update:definition': [SurveyDefinition] }>()
const store = useForms()
const { activeAgency } = useAdminTenancy()
const { records } = useAgencyFunding()
const typeName = ref({ en: '', fr: '' })
const typeFeedback = ref('')
const t = (en: string, fr: string) => props.locale === 'en' ? en : fr
const bilingual = (id: string, en: string, fr: string) => ({ id, name: { en, fr } })
const organizations = [
  bilingual('org-maple', 'Maple Community Collective', 'Collectif communautaire Maple'),
  bilingual('org-harbour', 'Harbour Township', 'Municipalité de Harbour'),
  bilingual('org-cedar', 'Cedar Learning Council', 'Conseil d’apprentissage Cedar'),
]
const types = [
  bilingual('nonprofit', 'Non-profit', 'Organisme sans but lucratif'),
  bilingual('municipality', 'Municipality', 'Municipalité'),
  bilingual('indigenous', 'Indigenous organization', 'Organisation autochtone'),
  bilingual('government', 'Government', 'Gouvernement'),
]
const counterparts = [
  bilingual('org-community-secretariat', 'Community Secretariat', 'Secrétariat communautaire'),
  bilingual('org-digital-office', 'Digital Office', 'Bureau du numérique'),
]
function fundingOptions(kind: 'program' | 'stream', examples: typeof types) {
  return [...examples, ...records.value.filter(record => record.kind === kind && !examples.some(example => example.id === record.id))
    .map(record => ({ id: record.id, name: record.title }))]
}
const audienceOptions = computed(() => ({
  organizationIds: organizations,
  organizationTypeIds: [...types, ...store.organizationTypes.value],
  programIds: fundingOptions('program', [bilingual('program-community', 'Community', 'Communauté'), bilingual('program-digital', 'Digital access', 'Accès numérique')]),
  streamIds: fundingOptions('stream', [bilingual('stream-access', 'Access', 'Accès'), bilingual('stream-equipment', 'Equipment', 'Équipement')]),
  agreementOrganizationIds: counterparts,
  agreementOrganizationTypeIds: [...types, ...store.organizationTypes.value],
}))
function value(event: Event) {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
function addType() {
  const added = store.addOrganizationType(typeName.value)
  typeFeedback.value = added ? t('Type saved locally.', 'Type enregistré localement.')
    : t('Enter a unique name in both languages.', 'Saisissez un nom unique dans les deux langues.')
  if (added) typeName.value = { en: '', fr: '' }
}
</script>

<template>
  <DesignerSettings :definition="definition" :locale="locale" :audience-options="audienceOptions" @update:definition="emit('update:definition', $event)">
    <template v-if="activeAgency?.source === 'manual'" #audience-actions>
      <gcds-input input-id="designer-type-en" :label="t('New organization type in English', 'Nouveau type d’organisation en anglais')" :lang="locale" :value="typeName.en" maxlength="100" validate-on="other" @gcdsInput="typeName.en = value($event)" />
      <gcds-input input-id="designer-type-fr" :label="t('New organization type in French', 'Nouveau type d’organisation en français')" :lang="locale" :value="typeName.fr" maxlength="100" validate-on="other" @gcdsInput="typeName.fr = value($event)" />
      <gcds-button type="button" button-role="secondary" @click="addType">{{ t('Save organization type locally', 'Enregistrer le type d’organisation localement') }}</gcds-button>
      <p v-if="typeFeedback" role="status">{{ typeFeedback }}</p>
    </template>
  </DesignerSettings>
</template>

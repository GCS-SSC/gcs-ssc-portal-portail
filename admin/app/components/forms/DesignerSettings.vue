<script setup lang="ts">
import { computed, ref, toRaw } from 'vue'
import type { SurveyDefinition } from '../../survey'

const props = defineProps<{ definition: SurveyDefinition; locale: 'en' | 'fr' }>()
const emit = defineEmits<{ 'update:definition': [SurveyDefinition] }>()
const store = useForms()
const { activeAgency } = useAdminTenancy()
const { records } = useAgencyFunding()
type Settings = NonNullable<SurveyDefinition['designer']>
type Audience = NonNullable<Settings['audience']>
type AudienceList = Exclude<keyof Audience, 'agreementStatus'>
type Message = 'intro' | 'privacy' | 'confirmation'
const messages = ['intro', 'privacy', 'confirmation'] as const
const languages = ['en', 'fr'] as const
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
type Criterion = { key: AudienceList; label: string; options: typeof types }
const criteria = computed(() => ([
  { key: 'organizationIds', label: t('Organizations', 'Organisations'), options: organizations },
  { key: 'organizationTypeIds', label: t('Organization types', 'Types d’organisation'), options: [...types, ...store.organizationTypes.value] },
  { key: 'programIds', label: t('Programs', 'Programmes'), options: fundingOptions('program', [bilingual('program-community', 'Community', 'Communauté'), bilingual('program-digital', 'Digital access', 'Accès numérique')]) },
  { key: 'streamIds', label: t('Streams', 'Volets'), options: fundingOptions('stream', [bilingual('stream-access', 'Access', 'Accès'), bilingual('stream-equipment', 'Equipment', 'Équipement')]) },
  { key: 'agreementOrganizationIds', label: t('Agreement counterpart organizations', 'Organisations partenaires aux ententes'), options: counterparts },
  { key: 'agreementOrganizationTypeIds', label: t('Agreement counterpart types', 'Types de partenaires aux ententes'), options: [...types, ...store.organizationTypes.value] },
] satisfies Criterion[]).map(entry => ({
  ...entry,
  options: [...entry.options, ...(props.definition.designer?.audience?.[entry.key]?.filter(id => !entry.options.some(option => option.id === id))
    .map(id => bilingual(id, id, id)) ?? [])],
})))

function value(event: Event) {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
function update(change: (settings: Settings) => void) {
  const definition = structuredClone(toRaw(props.definition))
  definition.designer ??= {}
  change(definition.designer)
  emit('update:definition', definition)
}
function setMessage(key: Message, lang: 'en' | 'fr', next: string) {
  update(settings => {
    const message = { en: settings[key]?.en ?? '', fr: settings[key]?.fr ?? '', [lang]: next }
    if (message.en || message.fr) settings[key] = message
    else delete settings[key]
  })
}
function setDate(key: 'opensOn' | 'closesOn', next: string) {
  update(settings => { if (next) settings[key] = next; else delete settings[key] })
}
function setStatus(next: string) {
  update(settings => {
    settings.audience ??= {}
    if (next === 'active' || next === 'inactive' || next === 'none') settings.audience.agreementStatus = next
    else delete settings.audience.agreementStatus
  })
}
function updateAudience(key: AudienceList, event: Event) {
  if (!(event instanceof CustomEvent) || !Array.isArray(event.detail)) return
  const values: unknown[] = event.detail
  const ids = criteria.value.find(item => item.key === key)?.options
    .filter(option => values.includes(option.id)).map(option => option.id) ?? []
  update(settings => {
    settings.audience ??= {}
    settings.audience[key] = ids
  })
}
function addType() {
  const added = store.addOrganizationType(typeName.value)
  typeFeedback.value = added ? t('Type saved locally.', 'Type enregistré localement.')
    : t('Enter a unique name in both languages.', 'Saisissez un nom unique dans les deux langues.')
  if (added) typeName.value = { en: '', fr: '' }
}
function messageLabel(key: Message) {
  if (key === 'intro') return t('Introduction', 'Introduction')
  if (key === 'privacy') return t('Privacy notice', 'Avis de confidentialité')
  return t('Confirmation message', 'Message de confirmation')
}
</script>

<template>
  <details class="design-options">
    <summary>{{ t('Respondent messages and availability', 'Messages et disponibilité du formulaire') }}</summary>
    <template v-for="message in messages" :key="message">
      <gcds-textarea v-for="language in languages" :key="language" :textarea-id="'designer-' + message + '-' + language" :label="messageLabel(message) + ' (' + language.toUpperCase() + ')'" :lang="locale" :value="definition.designer?.[message]?.[language] ?? ''" rows="2" maxlength="1500" validate-on="other" @gcdsInput="setMessage(message, language, value($event))" />
    </template>
    <gcds-select select-id="designer-save-resume" :label="t('Allow save and resume', 'Permettre l’enregistrement et la reprise')" :lang="locale" :value="definition.designer?.saveAndResume ? 'yes' : 'no'" validate-on="other" @gcdsChange="update(settings => { settings.saveAndResume = value($event) === 'yes' })">
      <option value="no">{{ t('No', 'Non') }}</option><option value="yes">{{ t('Yes', 'Oui') }}</option>
    </gcds-select>
    <SurveyDateInput name="designer-opens" :label="t('Opens on (UTC)', 'Ouverture (UTC)')" :locale="locale" :value="definition.designer?.opensOn ?? ''" :required="false" @change="setDate('opensOn', $event)" />
    <SurveyDateInput name="designer-closes" :label="t('Closes on (UTC)', 'Fermeture (UTC)')" :locale="locale" :value="definition.designer?.closesOn ?? ''" :required="false" @change="setDate('closesOn', $event)" />
  </details>
  <details class="design-options">
    <summary>{{ t('Audience and agreement rules', 'Règles de public et d’entente') }}</summary>
    <p>{{ t('An empty list allows any value. When you select options in several lists, the organization must match each list.', 'Une liste vide accepte toute valeur. Si vous choisissez des options dans plusieurs listes, l’organisation doit correspondre à chaque liste.') }}</p>
    <gcds-select select-id="designer-agreement-status" :label="t('Matching agreement status', 'État de l’entente correspondante')" :lang="locale" :value="definition.designer?.audience?.agreementStatus ?? ''" validate-on="other" @gcdsChange="setStatus(value($event))">
      <option value="">{{ t('Any', 'Tous') }}</option>
      <option value="active">{{ t('Active', 'Active') }}</option>
      <option value="inactive">{{ t('Inactive', 'Inactive') }}</option>
      <option value="none">{{ t('No matching agreement', 'Aucune entente correspondante') }}</option>
    </gcds-select>
    <gcds-checkboxes v-for="{ key, label, options } in criteria" :key="key" :name="'designer-' + key" :legend="label" :lang="locale"
      :options="JSON.stringify(options.map(option => ({ id: key + '-' + option.id, value: option.id, label: option.name[locale] })))"
      :value.prop="definition.designer?.audience?.[key] ?? []" validate-on="other" @gcdsChange="updateAudience(key, $event)" />
    <template v-if="activeAgency?.source === 'manual'">
      <gcds-input input-id="designer-type-en" :label="t('New organization type in English', 'Nouveau type d’organisation en anglais')" :lang="locale" :value="typeName.en" maxlength="100" validate-on="other" @gcdsInput="typeName.en = value($event)" />
      <gcds-input input-id="designer-type-fr" :label="t('New organization type in French', 'Nouveau type d’organisation en français')" :lang="locale" :value="typeName.fr" maxlength="100" validate-on="other" @gcdsInput="typeName.fr = value($event)" />
      <gcds-button type="button" button-role="secondary" @click="addType">{{ t('Save organization type locally', 'Enregistrer le type d’organisation localement') }}</gcds-button>
      <p v-if="typeFeedback" role="status">{{ typeFeedback }}</p>
    </template>
  </details>
</template>

<style scoped>
.design-options { margin-block: 1rem; }
summary { cursor: pointer; padding-block: .5rem; font-weight: 600; }
gcds-checkboxes { display: block; margin-block: .75rem; }
</style>

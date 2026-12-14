<script setup lang="ts">
import { nanoid } from 'nanoid'
import AdminGrantSettings from './AdminGrantSettings.vue'
import { createGrantSettings } from '~/domain/grantSettings'
import type { GrantSettings } from '~/domain/grantSettings'
import SurveyRenderer from '../../../../shared/forms/components/SurveyRenderer.vue'
import { createFormDefinition, designerCurrencies, maximumFields, tableTotalsModes, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import { answerKind, answerPart, buildQuestion, choice, kinds, languages, newColumn, questionDraft, saveQuestion, validPrompt } from '~/domain/applicationSections'
import type { Question } from '~/domain/applicationSections'
import { applicationSections } from '~/locales/applicationSections'

const props = defineProps<{ agencyId: string; question?: Question; sources: Question[]; section: string; questionCount: number }>()
const emit = defineEmits<{ save: [question: Question]; cancel: [] }>()
const { locale } = useLocale()
const copy = computed(() => applicationSections[locale.value])
const draft = reactive(questionDraft(props.question))
const grantDrafts = new Map<GrantSettings['type'], GrantSettings>()
const columnTypes = ['text', 'number', 'date'] as const
const initial = JSON.stringify(draft)
const dirty = computed(() => JSON.stringify(draft) !== initial)
defineExpose({ dirty })
const id = props.question?.id ?? 'q_' + nanoid()
const heading = useTemplateRef<HTMLElement>('heading')
const step = ref<'prompt' | 'type' | 'settings'>('prompt')
const headingId = useId()
const attempted = ref(false)
const error = computed(() => {
  if (!attempted.value) return ''
  if (step.value === 'prompt') return validPrompt(draft) ? '' : copy.value.invalid
  if (!draft.kind) return copy.value.selectType
  if (step.value === 'type' || buildQuestion(draft, id, props.question)) return ''
  switch (draft.kind) {
    case 'budget':
    case 'activities': return copy.value.invalidGrant
    case 'table': return copy.value.invalidTable
    case 'computed': return props.sources.length ? copy.value.invalidCalculation : copy.value.noSource
    case 'textarea': return copy.value.invalidLimit
    case 'upload': return copy.value.invalidUpload
    case 'repeat': return copy.value.invalidEntries
    default: return copy.value.choices
  }
})
function hintError(key: typeof languages[number]) {
  const hint = draft.hint[key]
  return error.value && (hint.length > 1000 || !hint.trim() && languages.some(language => draft.hint[language].trim()))
    ? copy.value.hintError : ''
}
function choiceError(key: typeof languages[number], index: number) {
  if (!error.value) return ''
  const labels = draft.options.map(option => option.label[key].trim().normalize().toLocaleLowerCase(key))
  const label = labels[index]
  return !label || label.length > 200 || labels.indexOf(label) !== labels.lastIndexOf(label) ? copy.value.choices : ''
}
function uploadError(field: 'accept' | 'maxFiles' | 'maxBytes') {
  if (!error.value) return ''
  const candidate = { ...draft, accept: '.pdf', maxFiles: '1', maxBytes: '1', [field]: draft[field] }
  return buildQuestion(candidate, id, props.question) ? '' : copy.value.invalidUpload
}
const available = computed(() => kinds.filter(kind => {
  if (props.question) return (props.question.type === 'repeat') === (kind === 'repeat')
  return kind !== 'repeat' || props.questionCount + 2 <= maximumFields
}))
const example = computed(() => {
  if (step.value !== 'type' || !draft.kind) return
  const choices = draft.options.map((option, index) => ({
    ...option, label: {
      en: option.label.en || applicationSections.en.choice + ' ' + (index + 1),
      fr: option.label.fr || applicationSections.fr.choice + ' ' + (index + 1),
    },
  }))
  if (draft.kind === 'computed') return
  const columns = draft.columns.map((column, index) => ({
    ...column, label: {
      en: column.label.en || applicationSections.en.column + ' ' + (index + 1),
      fr: column.label.fr || applicationSections.fr.column + ' ' + (index + 1),
    },
  }))
  const question = buildQuestion({ ...draft, columns, options: choices }, 'q_1', props.question)
  if (!question) return
  const definition = createFormDefinition()
  definition.questions = []
  definition.pages = definition.pages.map(page => ({ ...page, questionIds: [] }))
  return saveQuestion(definition, 'details', { ...question, visibleWhen: undefined })
})
const options = computed(() => JSON.stringify(available.value.map(value => ({
  id: 'answer-' + value, value, label: copy.value.types[value][0], hint: copy.value.types[value][1], checked: draft.kind === value,
}))))
const optionality = computed(() => JSON.stringify(yesNoOptions().map(({ label, value }) => ({
  id: 'optional-' + value, value, label: label[locale.value], checked: draft.optional === value,
}))))
function show(next: typeof step.value, invalid = false) {
  attempted.value = invalid
  step.value = next
  void nextTick(() => heading.value?.focus())
}
onMounted(() => heading.value?.focus())
function selectKind(event: Event) {
  draft.kind = available.value.find(kind => kind === adminInput(event))
  if ((draft.kind === 'activities' || draft.kind === 'budget') && draft.grant?.type !== draft.kind) {
    if (draft.grant) grantDrafts.set(draft.grant.type, draft.grant)
    draft.grant = grantDrafts.get(draft.kind) ?? createGrantSettings(draft.kind)
  }
}
function advance() {
  if (step.value === 'prompt') return validPrompt(draft) ? show('type') : show('prompt', true)
  if (!draft.kind) return show('type', true)
  const needsSettings = ['select', 'radio', 'dropdown', 'multiselect', 'checkboxes', 'currency', 'repeat', 'upload', 'table', 'computed', 'activities', 'budget'].includes(draft.kind)
  const preserveCharacters = props.question?.type === 'textarea' && props.question.wordLimit === undefined
  if (step.value === 'type' && (needsSettings || draft.kind === 'textarea' && !preserveCharacters)) return show('settings')
  const question = buildQuestion(draft, id, props.question)
  if (!question) return show(step.value, true)
  emit('save', question)
}
</script>

<template>
  <form :aria-labelledby="headingId" novalidate @submit.prevent="advance">
    <h4 :id="headingId" ref="heading" tabindex="-1">{{ section }} — {{ copy[step] }}</h4>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="step === 'prompt'">
      <p><strong>{{ copy.catalogue }}</strong> — {{ available.map(kind => copy.types[kind][0]).join(', ') }}</p>
      <div class="prompts">
        <div v-for="key in languages" :key="key">
          <gcds-input :lang="locale" :input-id="'prompt-' + key" :name="'prompt-' + key" :label="copy.prompt + ' — ' + copy[key]"
            :error-message="error && (!draft.label[key].trim() || draft.label[key].length > 200) ? copy.promptError : ''"
            :value="draft.label[key]" required validate-on="other" :maxlength="200" @gcdsInput="draft.label[key] = adminInput($event)" />
          <gcds-textarea :lang="locale" :textarea-id="'hint-' + key" :name="'hint-' + key" :label="copy.hint + ' — ' + copy[key]"
            :error-message="hintError(key)" :value="draft.hint[key]" :maxlength="1000" validate-on="other" @gcdsInput="draft.hint[key] = adminInput($event)" />
        </div>
      </div>
      <gcds-radios :lang="locale" name="optional" :legend="copy.optional" required validate-on="other" :options="optionality"
        :error-message="error && !draft.optional ? copy.optionalError : ''" :value="draft.optional" @gcdsChange="draft.optional = adminInput($event)" />
    </template>
    <template v-else-if="step === 'type'">
      <div class="answer-types">
        <gcds-radios :lang="locale" name="answer-type" :legend="copy.type" required validate-on="other" :options="options"
          :error-message="error" :value="draft.kind ?? ''" @gcdsChange="selectKind" />
        <div v-if="draft.kind" class="example">
          <strong>{{ copy.example }}</strong>
          <div v-if="example" inert>
            <SurveyRenderer :key="draft.kind" :model-value="{}" :definition="example" page-id="details" :locale="locale" />
          </div>
          <p role="status">{{ copy.types[draft.kind][2] }}</p>
        </div>
      </div>
      <p v-if="question && draft.kind !== answerKind(question)" role="alert">{{ copy.change }}</p>
    </template>
    <gcds-input v-else-if="draft.kind === 'textarea'" :lang="locale" name="words" input-id="words" :label="copy.limit" required
      :error-message="error" :value="draft.words" validate-on="other" :hint="copy.invalidLimit" @gcdsInput="draft.words = adminInput($event)" />
    <gcds-select v-else-if="draft.kind === 'currency'" :lang="locale" name="currency" select-id="currency" :label="copy.currency"
      :value="draft.currency" required validate-on="other" @gcdsChange="draft.currency = adminInput($event)">
      <option v-for="code in designerCurrencies" :key="code" :value="code">{{ code }}</option>
    </gcds-select>
    <AdminGrantSettings :agency-id="agencyId" v-else-if="(draft.kind === 'activities' || draft.kind === 'budget') && draft.grant"
      v-model="draft.grant" :locale="locale" :invalid="Boolean(error)" />
    <template v-else-if="draft.kind === 'table'">
      <gcds-input :lang="locale" name="max-rows" input-id="max-rows" :label="copy.rows" required inputmode="numeric"
        :error-message="error && !/^(?:[1-9]\d?|100)$/.test(draft.maxRows) ? error : ''" :value="draft.maxRows" validate-on="other" @gcdsInput="draft.maxRows = adminInput($event)" />
      <div v-for="(column, index) in draft.columns" :key="column.id">
        <div class="prompts">
          <gcds-input v-for="key in languages" :key="key" :lang="locale" :name="column.id + key" :input-id="column.id + key"
            :label="copy.column + ' ' + (index + 1) + ' — ' + copy[key]" required :maxlength="200" validate-on="other"
            :error-message="error && !column.label[key].trim() ? copy.missing : ''" :value="column.label[key]" @gcdsInput="column.label[key] = adminInput($event)" />
          <gcds-select :lang="locale" :name="column.id + '-type'" :select-id="column.id + '-type'" :label="copy.columnType + ' ' + (index + 1)"
            :value="column.type" required validate-on="other" @gcdsChange="column.type = columnTypes.find(type => type === adminInput($event)) ?? column.type">
            <option v-for="type in columnTypes" :key="type" :value="type">{{ copy.cell[type] }}</option>
          </gcds-select>
          <gcds-select :lang="locale" :name="column.id + '-required'" :select-id="column.id + '-required'" :label="copy.columnRequired + ' ' + (index + 1)"
            :value="column.required ? 'yes' : 'no'" required validate-on="other" @gcdsChange="column.required = adminInput($event) === 'yes'">
            <option v-for="option in yesNoOptions()" :key="option.value" :value="option.value">{{ option.label[locale] }}</option>
          </gcds-select>
        </div>
        <gcds-button :lang="locale" type="button" button-role="secondary" :disabled="draft.columns.length === 1" @gcdsClick="draft.columns.splice(index, 1)">{{ copy.removeColumn }} {{ index + 1 }}</gcds-button>
      </div>
      <gcds-button :lang="locale" type="button" button-role="secondary" :disabled="draft.columns.length >= 20" @gcdsClick="draft.columns.push(newColumn())">{{ copy.addColumn }}</gcds-button>
      <gcds-select :lang="locale" name="totals" select-id="totals" :label="copy.totals" :value="draft.totals" required validate-on="other" @gcdsChange="draft.totals = adminInput($event)">
        <option v-for="mode in tableTotalsModes" :key="mode" :value="mode">{{ copy.totalMode[mode] }}</option>
      </gcds-select>
    </template>
    <template v-else-if="draft.kind === 'computed'">
      <p>{{ copy.calculation }}</p>
      <p v-if="!sources.length && !error">{{ copy.noSource }}</p>
      <template v-if="sources.length">
        <div v-for="(part, index) in draft.calculation.parts" :key="part.key">
          <div class="prompts">
            <gcds-input v-for="key in languages" :key="key" :lang="locale" :name="'before-' + index + key" :input-id="'before-' + index + key"
              :label="copy.before + ' ' + (index + 1) + ' — ' + copy[key]" :value="part.before[key]" :maxlength="500"
              validate-on="other" @gcdsInput="part.before[key] = adminInput($event)" />
          </div>
          <gcds-select :lang="locale" :name="'source-' + index" :select-id="'source-' + index" :label="copy.source + ' ' + (index + 1)"
            :value="part.sourceId" :default-value="copy.choose" required validate-on="other" :error-message="error && !part.sourceId ? copy.choose : ''" @gcdsChange="part.sourceId = adminInput($event)">
            <option v-for="source in sources" :key="source.id" :value="source.id">{{ source.label[locale] }}</option>
          </gcds-select>
          <gcds-button :lang="locale" type="button" button-role="secondary" :disabled="draft.calculation.parts.length === 1" @gcdsClick="draft.calculation.parts.splice(index, 1)">{{ copy.removeSource }} {{ index + 1 }}</gcds-button>
        </div>
        <gcds-button :lang="locale" type="button" button-role="secondary" :disabled="draft.calculation.parts.length >= 20" @gcdsClick="draft.calculation.parts.push(answerPart())">{{ copy.addSource }}</gcds-button>
        <div class="prompts">
          <gcds-input v-for="key in languages" :key="key" :lang="locale" :name="'suffix-' + key" :input-id="'suffix-' + key"
            :label="copy.after + ' — ' + copy[key]" :value="draft.calculation.suffix[key]" :maxlength="500"
            validate-on="other" @gcdsInput="draft.calculation.suffix[key] = adminInput($event)" />
        </div>
      </template>
    </template>
    <template v-else-if="draft.kind === 'repeat'">
      <p>{{ copy.repeatHelp }}</p>
      <gcds-input :lang="locale" name="max-items" input-id="max-items" :label="copy.entries" :hint="copy.invalidEntries" required
        inputmode="numeric" :error-message="error" :value="draft.maxItems" validate-on="other" @gcdsInput="draft.maxItems = adminInput($event)" />
    </template>
    <template v-else-if="draft.kind === 'upload'">
      <p>{{ copy.files }} {{ draft.accept }}</p>
      <gcds-input :lang="locale" name="file-types" input-id="file-types" :label="copy.accept" :hint="copy.acceptHint"
        :required="question?.type !== 'upload' || Boolean(question.accept?.length)" :error-message="uploadError('accept')" :value="draft.accept" validate-on="other" @gcdsInput="draft.accept = adminInput($event)" />
      <gcds-input :lang="locale" name="max-files" input-id="max-files" :label="copy.maximum" required inputmode="numeric"
        :error-message="uploadError('maxFiles')" :value="draft.maxFiles" validate-on="other" @gcdsInput="draft.maxFiles = adminInput($event)" />
      <gcds-input :lang="locale" name="max-bytes" input-id="max-bytes" :label="copy.size" required inputmode="numeric"
        :error-message="uploadError('maxBytes')" :value="draft.maxBytes" validate-on="other" @gcdsInput="draft.maxBytes = adminInput($event)" />
    </template>
    <template v-else>
      <p>{{ copy.choices }}</p>
      <div v-for="(option, index) in draft.options" :key="option.value">
        <gcds-input v-for="key in languages" :key="key" :lang="locale" :name="option.value + key" :input-id="option.value + key"
          :label="copy.choice + ' ' + (index + 1) + ' — ' + copy[key]" required :maxlength="200" validate-on="other"
          :error-message="choiceError(key, index)" :value="option.label[key]" @gcdsInput="option.label[key] = adminInput($event)" />
        <gcds-button :lang="locale" type="button" button-role="secondary" :disabled="draft.options.length <= 2" @gcdsClick="draft.options.splice(index, 1)">{{ copy.less }} {{ index + 1 }}</gcds-button>
      </div>
      <gcds-button :lang="locale" type="button" button-role="secondary" :disabled="draft.options.length >= 50" @gcdsClick="draft.options.push(choice())">{{ copy.more }}</gcds-button>
    </template>
    <div class="production-actions">
      <gcds-button :lang="locale" type="submit">{{ copy.continue }}</gcds-button>
      <gcds-button v-if="step !== 'prompt'" :lang="locale" type="button" button-role="secondary" @gcdsClick="show(step === 'type' ? 'prompt' : 'type')">{{ copy.back }}</gcds-button>
      <gcds-button :lang="locale" type="button" button-role="secondary" @gcdsClick="emit('cancel')">{{ copy.cancel }}</gcds-button>
    </div>
  </form>
</template>

<style scoped>
.prompts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr)); gap: 1rem; }
.prompts gcds-textarea { --gcds-textarea-margin: 0; }
.answer-types { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.5rem; align-items: start; }
.example { background: #eef1f4; padding: 1.25rem; overflow-wrap: anywhere; }
.example p { font: var(--gcds-font-text-small); margin-bottom: 0; }
@container (min-width: 46rem) {
  .answer-types { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); }
  .example { position: sticky; top: 1rem; }
}
.example strong { display: block; }
.production-actions { margin-top: 1.5rem; }
</style>

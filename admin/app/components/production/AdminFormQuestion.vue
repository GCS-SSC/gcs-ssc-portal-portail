<script setup lang="ts">
import { nanoid } from 'nanoid'
import { SurveyRenderer } from '@gcs-ssc-portal-portail/forms/components'
import { createFormDefinition, uploadDefaults, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import { answerKind, buildQuestion, choice, fileTypes, kinds, languages, questionDraft, validPrompt } from '~/domain/applicationSections'
import type { Question } from '~/domain/applicationSections'
import { applicationSections } from '~/locales/applicationSections'

const props = defineProps<{ question?: Question; section: string }>()
const emit = defineEmits<{ save: [question: Question]; cancel: [] }>()
const { locale } = useLocale()
const copy = computed(() => applicationSections[locale.value])
const draft = reactive(questionDraft(props.question))
const initial = JSON.stringify(draft)
const dirty = computed(() => JSON.stringify(draft) !== initial)
defineExpose({ dirty })
const id = props.question?.id ?? 'q_' + nanoid()
const heading = useTemplateRef<HTMLElement>('heading')
const step = ref<'prompt' | 'type' | 'settings'>('prompt')
const error = ref('')
const upload = computed(() => props.question?.type === 'upload' ? props.question : undefined)
const example = computed(() => {
  if (step.value !== 'type' || !draft.kind) return
  const choices = draft.options.map((option, index) => ({
    ...option, label: {
      en: option.label.en || applicationSections.en.choice + ' ' + (index + 1),
      fr: option.label.fr || applicationSections.fr.choice + ' ' + (index + 1),
    },
  }))
  const question = buildQuestion({ ...draft, options: choices }, 'q_1')
  if (!question) return
  return { ...createFormDefinition(), questions: [question] }
})
const options = computed(() => JSON.stringify(kinds.map(value => ({
  id: 'answer-' + value, value, label: copy.value.types[value][0], hint: copy.value.types[value][1], checked: draft.kind === value,
}))))
const optionality = computed(() => JSON.stringify(yesNoOptions().map(({ label, value }) => ({
  id: 'optional-' + value, value, label: label[locale.value], checked: draft.optional === value,
}))))
function show(next: typeof step.value, message = '') {
  error.value = message
  step.value = next
  void nextTick(() => heading.value?.focus())
}
onMounted(() => heading.value?.focus())
function selectKind(event: Event) {
  draft.kind = kinds.find(kind => kind === adminInput(event))
}
function advance() {
  if (step.value === 'prompt') return validPrompt(draft) ? show('type') : show('prompt', copy.value.invalid)
  if (!draft.kind) return show('type', copy.value.selectType)
  const preserveCharacters = props.question?.type === 'textarea' && props.question.wordLimit === undefined
  if (step.value === 'type' && (['select', 'checkboxes', 'upload'].includes(draft.kind) || draft.kind === 'textarea' && !preserveCharacters)) return show('settings')
  const question = buildQuestion(draft, id, props.question)
  if (!question) return show(step.value, draft.kind === 'textarea' ? copy.value.invalidLimit : copy.value.choices)
  emit('save', question)
}
</script>

<template>
  <h4 ref="heading" tabindex="-1">{{ section }} — {{ copy[step] }}</h4>
  <p v-if="error" role="alert">{{ error }}</p>
  <template v-if="step === 'prompt'">
    <div class="prompts">
      <div v-for="key in languages" :key="key">
        <gcds-input :lang="locale" :input-id="'prompt-' + key" :name="'prompt-' + key" :label="copy.prompt + ' — ' + copy[key]"
          :value="draft.label[key]" required validate-on="other" :maxlength="200" @gcdsInput="draft.label[key] = adminInput($event)" />
        <gcds-textarea :lang="locale" :textarea-id="'hint-' + key" :name="'hint-' + key" :label="copy.hint + ' — ' + copy[key]"
          :value="draft.hint[key]" :maxlength="1000" validate-on="other" @gcdsInput="draft.hint[key] = adminInput($event)" />
      </div>
    </div>
    <gcds-radios :lang="locale" name="optional" :legend="copy.optional" required validate-on="other" :options="optionality"
      :value="draft.optional" @gcdsChange="draft.optional = adminInput($event)" />
  </template>
  <template v-else-if="step === 'type'">
    <div class="answer-types">
      <gcds-radios :lang="locale" name="answer-type" :legend="copy.type" required validate-on="other" :options="options"
        :value="draft.kind ?? ''" @gcdsChange="selectKind" />
      <div v-if="example && draft.kind" class="example">
        <strong>{{ copy.example }}</strong>
        <div inert>
          <SurveyRenderer :key="draft.kind" :model-value="{}" :definition="example" page-id="details" :locale="locale" />
        </div>
        <p role="status">{{ copy.types[draft.kind][2] }}</p>
      </div>
    </div>
    <p v-if="question && draft.kind !== answerKind(question)" role="alert">{{ copy.change }}</p>
  </template>
  <gcds-input v-else-if="draft.kind === 'textarea'" :lang="locale" name="words" input-id="words" :label="copy.limit" required
    :value="draft.words" validate-on="other" :hint="copy.invalidLimit" @gcdsInput="draft.words = adminInput($event)" />
  <p v-else-if="draft.kind === 'upload'">
    {{ copy.files }} {{ (upload?.accept ?? fileTypes).join(', ') }}.
    {{ copy.maximum }} — {{ upload?.maxFiles ?? uploadDefaults.maxFiles }}.
    {{ copy.size }} — {{ (upload?.maxBytes ?? uploadDefaults.maxBytes).toLocaleString(locale) }}.
  </p>
  <template v-else>
    <p>{{ copy.choices }}</p>
    <div v-for="(option, index) in draft.options" :key="option.value">
      <gcds-input v-for="key in languages" :key="key" :lang="locale" :name="option.value + key" :input-id="option.value + key"
        :label="copy.choice + ' ' + (index + 1) + ' — ' + copy[key]" required :maxlength="200" validate-on="other"
        :value="option.label[key]" @gcdsInput="option.label[key] = adminInput($event)" />
      <gcds-button :lang="locale" button-role="secondary" :disabled="draft.options.length <= 2" @gcdsClick="draft.options.splice(index, 1)">{{ copy.less }} {{ index + 1 }}</gcds-button>
    </div>
    <gcds-button :lang="locale" button-role="secondary" :disabled="draft.options.length >= 50" @gcdsClick="draft.options.push(choice())">{{ copy.more }}</gcds-button>
  </template>
  <div class="production-actions">
    <gcds-button :lang="locale" @gcdsClick="advance">{{ copy.continue }}</gcds-button>
    <gcds-button v-if="step !== 'prompt'" :lang="locale" button-role="secondary" @gcdsClick="show(step === 'type' ? 'prompt' : 'type')">{{ copy.back }}</gcds-button>
    <gcds-button :lang="locale" button-role="secondary" @gcdsClick="emit('cancel')">{{ copy.cancel }}</gcds-button>
  </div>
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

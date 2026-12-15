<script setup lang="ts">
import { usePreviewLanguage } from '~/domain/opportunityWorkspace'
import SurveyRenderer from '../../../../shared/forms/components/SurveyRenderer.vue'
import type { ApplicationPreviewOrigin } from '~/domain/opportunityNavigation'
import type { ApplicationPreviewSource } from '~/domain/applicationPreview'
import { applicationPreviewCopy } from '~/locales/applicationPreview'
import { awardHint, fields, previewRevisions, useApplicationRehearsal } from '~/domain/applicationPreview'

const props = defineProps<ApplicationPreviewSource & { origin: ApplicationPreviewOrigin }>()
const emit = defineEmits<{ close: [] }>()
const language = usePreviewLanguage()
const copy = computed(() => applicationPreviewCopy[language.value])
const { checks, answers, routes, index, current, ending, denied, errors, attempted, next, back, restart } = useApplicationRehearsal(props)
const panel = ref<HTMLElement>()
const heading = ref<HTMLElement>()
const criteria = computed(() => props.opportunity.context.information?.eligibility?.[language.value] ?? copy.value.missing)
const range = computed(() => awardHint(props.opportunity, language.value))
const radio = computed(() => index.value ? 'confirmed' : 'eligible')
const options = computed(() => JSON.stringify((['yes', 'no'] as const).map(value => ({
  id: 'preview-' + radio.value + '-' + value, label: copy.value[value], value, checked: checks.value[radio.value] === value,
}))))
const title = computed(() => {
  if (!index.value) return copy.value.eligibility
  if (index.value === 1) return copy.value.checks
  if (ending.value) return copy.value.end
  return current.value?.form.definition.title[language.value] ?? copy.value.review
})

const instance = useId()
function errorContext() {
  const step = current.value
  if (!step) return null
  return {
    identity: {
      organizationId: 'admin-preview', personId: instance, bundleId: instance, revision: String(step.form.revision),
      formId: step.form.formId, access: 'edit' as const, editable: true,
    },
    definition: step.form.definition, answers: answers.value[step.position] ?? {}, heading: heading.value ?? null,
  }
}

async function move(action: () => boolean | void) {
  const valid = action()
  await nextTick()
  if (valid === false) {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    const summary = panel.value?.querySelector<HTMLElement>('.local-error-index h3')
    if (summary) return summary.focus()
    const field = index.value === 1 && fields.find(key => errors.value[key])
    const id = field ? 'preview-' + field : 'preview-' + radio.value + '-yes'
    for (const host of panel.value?.querySelectorAll('gcds-input, gcds-radios') ?? []) {
      const input = host.shadowRoot?.getElementById(id)
      if (input) return input.focus()
    }
  }
  heading.value?.focus()
}
</script>

<template>
  <form ref="panel" novalidate @submit.prevent.stop="move(next)" :lang="language" class="application-preview">
    <gcds-select select-id="preview-language" name="preview-language" :label="copy.language" :lang="language" :value="language"
      validate-on="other" @gcdsChange="language = adminInput($event) === 'fr' ? 'fr' : 'en'">
      <option value="en" lang="en">English</option>
      <option value="fr" lang="fr">Français</option>
    </gcds-select>
    <h2>{{ opportunity.context.title[language] }}</h2>
    <p>{{ previewRevisions(props, language) }} · {{ copy.hint }}</p>
    <h3 ref="heading" tabindex="-1">{{ title }}</h3>
    <p v-if="denied">{{ copy.denied }}</p>
    <template v-else-if="index < 2">
      <p v-if="!index" class="criteria">{{ criteria }}</p>
      <template v-else>
        <gcds-input v-for="key in fields" :key="key" :input-id="'preview-' + key" :name="'preview-' + key"
          :label="copy[key]" :value="checks[key]" required :lang="language" validate-on="other"
          :hint="key === 'amountCents' ? range : undefined"
          :error-message="attempted && errors[key] ? key === 'amountCents' && checks[key] ? copy.range : copy.required : ''"
          @gcdsInput="checks[key] = adminInput($event)" />
      </template>
      <gcds-radios :key="radio" :name="'preview-' + radio" :legend="copy[radio]" :lang="language" :options="options"
        :value="checks[radio]" required validate-on="other"
        :error-message="attempted && index && errors.confirmed ? copy.confirmError : attempted && !checks[radio] ? copy.required : ''"
        @gcdsChange="checks[radio] = adminInput($event)" />
    </template>
    <template v-else-if="current">
      <p>{{ copy.revision }} {{ current.form.revision }}</p>
      <template v-if="!current.number">
        <p>{{ current.form.definition.designer?.intro?.[language] }}</p>
        <p>{{ current.form.definition.designer?.privacy?.[language] }}</p>
      </template>
      <p v-if="current.form.definition.questions.some(question => question.type === 'upload')">{{ copy.metadata }}</p>
      <SurveyRenderer :key="current.position + '-' + current.page.id" :model-value="answers[current.position] ?? {}"
        :definition="current.form.definition" :page-id="current.page.id" :locale="language" :show-errors="attempted" :error-context="errorContext"
        @update:model-value="answers[current.position] = $event" />
    </template>
    <p v-else-if="ending" class="criteria">{{ ending[language] }}</p>
    <template v-else>
      <p class="criteria">{{ criteria }}</p>
      <dl>
        <dt>{{ copy.eligible }}</dt><dd>{{ copy.yes }}</dd>
        <template v-for="key in fields" :key="key"><dt>{{ copy[key] }}</dt><dd>{{ checks[key] }}</dd></template>
        <dt>{{ copy.confirmed }}</dt><dd>{{ copy.yes }}</dd>
      </dl>
      <section v-for="{ form, route } in routes" :key="form.formId">
        <h4>{{ form.definition.title[language] }} · {{ copy.revision }} {{ form.revision }}</h4>
        <SurveyRenderer readonly :model-value="route.answers" :definition="form.definition" :locale="language" />
      </section>
    </template>
    <div class="actions">
      <gcds-button v-if="!denied && (index < 2 || current)" type="submit" :lang="language">{{ copy.next }}</gcds-button>
      <gcds-button v-if="index || denied" type="button" :lang="language" button-role="secondary" @gcdsClick="move(back)">{{ denied ? copy.change : copy.back }}</gcds-button>
      <gcds-button type="button" :lang="language" button-role="secondary" @gcdsClick="move(restart)">{{ copy.restart }}</gcds-button>
      <gcds-button type="button" :lang="language" button-role="secondary" @gcdsClick="emit('close')">{{ copy.close[origin] }}</gcds-button>
    </div>
  </form>
</template>

<style scoped>
.application-preview { overflow-wrap: anywhere; }
.actions { display: flex; flex-wrap: wrap; gap: 1rem; margin-block: 1.5rem; }
.criteria { white-space: pre-wrap; }
dt { font-weight: bold; }
dd { margin: 0 0 1rem; }
</style>

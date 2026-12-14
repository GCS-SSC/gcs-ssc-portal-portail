<script setup lang="ts" generic="T extends GrantOption">
import type { GrantOption } from '@gcs-ssc-portal-portail/forms'
import { grantSettings } from '~/locales/grantSettings'

const props = defineProps<{
  locale: 'en' | 'fr'
  field: 'outcomes' | 'responsibleParties' | 'categories' | 'fiscalYears' | 'costItems' | 'fundingTypes' | 'fundingSubtypes'
  invalid: boolean
  missing?: string
  blocked?: (id: string) => string
  disableAdd?: boolean
  create: () => T
}>()
const items = defineModel<T[]>({ required: true })
const copy = computed(() => grantSettings[props.locale])
const labels = computed(() => copy.value[props.field])
const prefix = computed(() => 'grant-' + props.field)
const container = useTemplateRef<HTMLElement>('container')
function focusControl(index: number) {
  void nextTick(() => requestAnimationFrame(() => {
    const input = container.value?.querySelector(`[input-id="${prefix.value}-${index + 1}-en"]`)
    const control = input ?? container.value?.querySelector('[data-add]')
    control?.shadowRoot?.querySelector<HTMLElement>('input, button')?.focus()
  }))
}
function add() {
  const index = items.value.length
  items.value = [...items.value, props.create()]
  focusControl(index)
}
function remove(index: number) {
  items.value = items.value.filter((_, position) => position !== index)
  focusControl(index)
}
</script>

<template>
  <div ref="container">
    <gcds-fieldset :id="prefix" :lang="locale" :legend="labels[0]" legend-size="h4">
      <gcds-error-message v-if="invalid && missing && !items.length" :lang="locale" :message-id="prefix + '-error'">{{ missing }}</gcds-error-message>
      <div v-for="(item, index) in items" :key="item.id" class="grant-option">
        <div class="grant-labels">
          <gcds-input v-for="language in (['en', 'fr'] as const)" :key="language" :lang="locale"
            :input-id="prefix + '-' + (index + 1) + '-' + language" :name="prefix + '-' + (index + 1) + '-' + language"
            :label="labels[1] + ' ' + (index + 1) + ' — ' + copy[language]" :value="item.label[language]"
            :maxlength="255" required validate-on="other"
            :error-message="invalid && (!item.label[language].trim() || item.label[language].length > 255) ? copy.labelError : ''"
            @gcdsInput="item.label[language] = adminInput($event)" />
        </div>
        <slot :item="item" :control="prefix + '-' + (index + 1)" :number="index + 1" />
        <p v-if="blocked?.(item.id)">{{ blocked(item.id) }}</p>
        <gcds-button v-else type="button" size="small" button-role="secondary" @click="remove(index)">
          {{ copy.remove }} {{ labels[1].toLocaleLowerCase(locale) }} {{ index + 1 }}
        </gcds-button>
      </div>
      <gcds-button v-if="items.length < (field === 'fundingTypes' ? 100 : 200)" data-add type="button" size="small"
        button-role="secondary" :disabled="disableAdd" @click="add">{{ labels[2] }}</gcds-button>
    </gcds-fieldset>
  </div>
</template>

<style scoped>
.grant-option { margin-block-end: 1rem; }
.grant-labels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 1rem; }
.grant-labels > * { min-width: 0; }
</style>

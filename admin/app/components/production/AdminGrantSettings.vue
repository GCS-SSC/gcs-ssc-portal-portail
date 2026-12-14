<script setup lang="ts">
import { grantOption, rowLimit } from '~/domain/grantSettings'
import type { GrantSettings } from '~/domain/grantSettings'
import { grantSettings } from '~/locales/grantSettings'
import AdminGrantOptions from './AdminGrantOptions.vue'
import AdminGrantBudget from './AdminGrantBudget.vue'

const props = defineProps<{ agencyId: string; locale: 'en' | 'fr'; invalid: boolean }>()
const grant = defineModel<GrantSettings>({ required: true })
const copy = computed(() => grantSettings[props.locale])
const requirements = ['requireOutcomes', 'requireResponsibleParties', 'bilingual'] as const
const options = computed(() => JSON.stringify(requirements.map(value => ({ id: 'grant-' + value, value, label: copy.value[value] }))))
const selected = computed(() => {
  const current = grant.value
  return current.type === 'activities' ? requirements.filter(key => current.config[key]) : []
})
function changeRequirements(values: string[]) {
  if (grant.value.type !== 'activities') return
  for (const key of requirements) grant.value.config[key] = values.includes(key)
}
const limit = ref('')
watch(grant, current => {
  limit.value = Number.isFinite(current.config.maxRows) ? String(current.config.maxRows) : ''
}, { immediate: true })
function changeLimit(value: string) {
  limit.value = value
  grant.value.config.maxRows = rowLimit(value)
}
</script>

<template>
  <div class="grant-settings">
    <gcds-input :lang="locale" input-id="grant-max-rows" name="grant-max-rows" :label="copy.rows" :hint="copy.range"
      inputmode="numeric" required validate-on="other" :value="limit"
      :error-message="invalid && !(grant.config.maxRows >= 1 && grant.config.maxRows <= 100) ? copy.range : ''"
      @gcdsInput="changeLimit(adminInput($event))" />
    <template v-if="grant.type === 'activities'">
      <gcds-checkboxes :lang="locale" name="grant-requirements" :legend="copy.requirements" :options="options"
        :value.prop="selected" validate-on="other" @gcdsChange="changeRequirements($event.detail)" />
      <AdminGrantOptions v-model="grant.config.outcomes" field="outcomes" :locale="locale" :invalid="invalid"
        :missing="grant.config.requireOutcomes ? copy.missing : ''" :create="grantOption" />
      <AdminGrantOptions v-model="grant.config.responsibleParties" field="responsibleParties" :locale="locale" :invalid="invalid"
        :missing="grant.config.requireResponsibleParties ? copy.missing : ''" :create="grantOption" />
    </template>
    <AdminGrantBudget v-else :agency-id="agencyId" v-model="grant" :locale="locale" :invalid="invalid" />
  </div>
</template>

<style scoped>
.grant-settings { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
</style>

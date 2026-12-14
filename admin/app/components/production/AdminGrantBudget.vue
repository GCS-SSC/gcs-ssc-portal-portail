<script setup lang="ts">
import { budgetConfigSchema } from '@gcs-ssc-portal-portail/forms'
import type { BudgetConfig } from '@gcs-ssc-portal-portail/forms'
import AdminGrantStreams from './AdminGrantStreams.vue'
import type { GrantSettings } from '~/domain/grantSettings'
import { grantOption, switchBudgetSource } from '~/domain/grantSettings'
import { grantSettings } from '~/locales/grantSettings'
import AdminGrantOptions from './AdminGrantOptions.vue'

const props = defineProps<{ agencyId: string; locale: 'en' | 'fr'; invalid: boolean }>()
const grant = defineModel<Extract<GrantSettings, { type: 'budget' }>>({ required: true })
const budget = computed(() => grant.value.config)
const source = computed(() => budget.value.sourceStreamIds === undefined ? 'manual' : 'streams')
const sources = computed(() => JSON.stringify(['streams', 'manual'].map(value => ({
  id: 'grant-' + value, value, checked: source.value === value,
  label: value === 'streams' ? copy.value.useStreams : copy.value.manual,
}))))
const copy = computed(() => grantSettings[props.locale])
const currencies = budgetConfigSchema.shape.currencies.element.options
const currencyOptions = JSON.stringify(currencies.map(value => ({ id: 'grant-' + value, label: value, value })))
const totals = ['stacking', 'costSharing'] as const
function updateCurrencies(values: string[]) {
  budget.value.currencies = currencies.filter(value => values.includes(value))
}
function totalOptions(name: string) {
  return JSON.stringify(totals.map(value => ({ id: name + '-' + value, label: copy.value[value], value })))
}
function updateTotals(type: BudgetConfig['fundingTypes'][number], values: string[]) {
  for (const key of totals) type[key] = values.includes(key)
}
function linkedCategory(id: string) {
  return budget.value.costItems.some(item => item.categoryId === id || item.calculation.sourceCategoryId === id) ? copy.value.linked : ''
}
function linkedType(id: string) {
  return budget.value.fundingSubtypes.some(item => item.typeId === id) ? copy.value.linkedType : ''
}
function newItem(): BudgetConfig['costItems'][number] {
  return { ...grantOption(), categoryId: budget.value.categories[0]?.id ?? '',
    calculation: { mode: 'manual', sourceCategoryId: null, percentage: null, allowOverride: false } }
}
function newType() {
  return { ...grantOption(), stacking: false, costSharing: false }
}
function newSubtype() {
  return { ...grantOption(), typeId: budget.value.fundingTypes[0]?.id ?? '' }
}
function allowsCategory(item: BudgetConfig['costItems'][number], id: string) {
  return item.calculation.mode === 'manual' || !budget.value.costItems.some(other => other.calculation.sourceCategoryId === id)
}
</script>

<template>
  <gcds-checkboxes :lang="locale" name="grant-currencies" :legend="copy.currencies" :options="currencyOptions"
    :value.prop="budget.currencies" required validate-on="other" :error-message="invalid && !budget.currencies.length ? copy.currencyError : ''"
    @gcdsChange="updateCurrencies($event.detail)" />
  <AdminGrantOptions v-model="budget.fiscalYears" field="fiscalYears" :locale="locale" :invalid="invalid"
    :missing="copy.required" :create="grantOption" />
  <gcds-radios :lang="locale" name="grant-source" :legend="copy.source" :options="sources" :value="source"
    required validate-on="other" @gcdsChange="switchBudgetSource(grant, adminInput($event))" />
  <AdminGrantStreams v-if="source === 'streams'" :agency-id="agencyId" :budget="budget" :locale="locale" :invalid="invalid" />
  <template v-else>
    <AdminGrantOptions v-model="budget.categories" field="categories" :locale="locale" :invalid="invalid"
      :missing="copy.required" :create="grantOption" :blocked="linkedCategory" />
    <AdminGrantOptions v-model="budget.costItems" field="costItems" :locale="locale" :invalid="invalid"
      :missing="copy.required" :create="newItem" :disable-add="!budget.categories.length">
      <template #default="{ item, control: name, number }">
        <gcds-select :lang="locale" :name="name + '-category'" :select-id="name + '-category'" :label="copy.category + ' ' + number"
          :value="item.categoryId" required validate-on="other" @gcdsChange="item.categoryId = adminInput($event)">
          <option v-for="(category, index) in budget.categories" :key="category.id" :value="category.id" :disabled="!allowsCategory(item, category.id)">
            {{ category.label[locale] || copy.category + ' ' + (index + 1) }}
          </option>
        </gcds-select>
      </template>
    </AdminGrantOptions>
  </template>
  <p>{{ copy.fundingHint }}</p>
  <AdminGrantOptions v-model="budget.fundingTypes" field="fundingTypes" :locale="locale" :invalid="invalid"
    :create="newType" :blocked="linkedType">
    <template #default="{ item, control: name, number }">
      <gcds-checkboxes :lang="locale" :name="name" :legend="copy.flags + ' ' + number" :options="totalOptions(name)"
        :value.prop="totals.filter(key => item[key])" validate-on="other" @gcdsChange="updateTotals(item, $event.detail)" />
    </template>
  </AdminGrantOptions>
  <AdminGrantOptions v-if="budget.fundingTypes.length" v-model="budget.fundingSubtypes" field="fundingSubtypes"
    :locale="locale" :invalid="invalid" :create="newSubtype">
    <template #default="{ item, control: name, number }">
      <gcds-select :lang="locale" :name="name + '-type'" :select-id="name + '-type'" :label="copy.type + ' ' + number"
        :value="item.typeId" required validate-on="other" @gcdsChange="item.typeId = adminInput($event)">
        <option v-for="(type, index) in budget.fundingTypes" :key="type.id" :value="type.id">
          {{ type.label[locale] || copy.type + ' ' + (index + 1) }}
        </option>
      </gcds-select>
    </template>
  </AdminGrantOptions>
</template>

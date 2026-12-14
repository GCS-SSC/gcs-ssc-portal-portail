<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import type { PortalOrganization } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ organizations: PortalOrganization[]; disabled: boolean }>()
const selected = defineModel<string>({ required: true })
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const search = ref('')
const options = computed(() => {
  const query = search.value.trim().toLowerCase()
  return props.organizations.filter(item => !query || item.name.toLowerCase().includes(query)
    || displayRecordId('organization', item.id).toLowerCase().includes(query))
})
function filter(event: Event) {
  search.value = adminInput(event)
  if (!options.value.some(item => item.id === selected.value)) selected.value = ''
}
</script>

<template>
  <div class="recipient">
    <gcds-input v-if="organizations.length > 25" input-id="publication-search" name="publication-search"
      :label="copy.searchOrganizations" :lang="locale" :value="search" :disabled="disabled" @gcdsInput="filter" />
    <gcds-select :key="search" select-id="publication-organization" name="publication-organization" required
      :label="copy.selectOrganization" :lang="locale" :value="selected" :disabled="disabled || !options.length"
      validate-on="other" @gcdsChange="selected = adminInput($event)">
      <option value="">{{ copy.choose }}</option>
      <option v-for="item in options" :key="item.id" :value="item.id">{{ item.name }} · {{ displayRecordId('organization', item.id) }}</option>
    </gcds-select>
    <p v-if="!options.length" role="status">{{ copy.noMatches }}</p>
  </div>
</template>

<style scoped>
.recipient { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; min-width: 0; }
</style>

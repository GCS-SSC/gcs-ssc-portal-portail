<script setup lang="ts">
import { productionCopy } from '~/locales/production'

defineProps<{ id: string; label: string; busy?: boolean }>()
defineEmits<{ search: [] }>()
const value = defineModel<string>({ required: true })
const { locale } = useLocale()
</script>

<template>
  <form class="production-actions catalogue-search" @submit.prevent="$emit('search')">
    <gcds-input :input-id="id" :name="id" :label="label" :lang="locale" :value="value"
      maxlength="120" validate-on="other" @gcdsInput="value = adminInput($event)" />
    <gcds-button type="submit" :lang="locale" :disabled="busy">{{ productionCopy[locale].search }}</gcds-button>
  </form>
</template>

<style scoped>
.catalogue-search { align-items: end; margin-block: var(--gcds-spacing-200); }
.catalogue-search gcds-input { --gcds-input-margin: 0; max-inline-size: 100%; min-inline-size: 0; }
</style>

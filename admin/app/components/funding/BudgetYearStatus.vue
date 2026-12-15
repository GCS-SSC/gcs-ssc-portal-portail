<script setup lang="ts">
import AdminRequestError from '../production/AdminRequestError.vue'
import { fundingCopy } from '~/locales/funding'
import { productionCopy } from '~/locales/production'

defineProps<{ failure?: ReturnType<typeof adminFailure> }>()
const emit = defineEmits<{ retry: [] }>()
const { locale } = useLocale()
</script>

<template>
  <div v-if="failure" role="alert">
    <gcds-error-message v-if="failure === 'unavailable'" message-id="budget-year-error" :lang="locale">
      {{ fundingCopy[locale].yearLoadFailed }}
    </gcds-error-message>
    <AdminRequestError v-else :code="failure" />
    <gcds-button v-if="failure !== 'expired' && failure !== 'forbidden'" type="button" size="small"
      :lang="locale" button-role="secondary" @gcdsClick="emit('retry')">{{ productionCopy[locale].retry }}</gcds-button>
  </div>
  <p v-else role="status">{{ productionCopy[locale].loading }}</p>
</template>

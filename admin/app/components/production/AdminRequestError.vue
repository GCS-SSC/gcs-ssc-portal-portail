<script setup lang="ts">
import { productionCopy } from '~/locales/production'

defineProps<{ code?: ReturnType<typeof adminFailure> }>()

const { locale, localePath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
</script>

<template>
  <div v-if="code" role="alert">
    <gcds-error-message message-id="admin-request-error" :lang="locale">{{ copy[code] }}</gcds-error-message>
    <NuxtLink v-if="code === 'expired'" :to="localePath('/')">{{ t('signIn') }}</NuxtLink>
  </div>
</template>

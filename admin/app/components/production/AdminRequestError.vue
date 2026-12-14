<script setup lang="ts">
import { productionCopy } from '~/locales/production'

const props = defineProps<{ code?: ReturnType<typeof adminFailure>; staleBudget?: { en: string; fr: string } }>()

const { locale, localePath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const message = computed(() => props.code === 'invalid' && props.staleBudget
  ? copy.value.staleBudget.replace('{question}', () => props.staleBudget?.[locale.value] ?? '')
  : props.code && copy.value[props.code])
</script>

<template>
  <div v-if="code">
    <gcds-error-message message-id="admin-request-error" :lang="locale">{{ message }}</gcds-error-message>
    <NuxtLink v-if="code === 'expired'" :to="localePath('/')">{{ t('signIn') }}</NuxtLink>
  </div>
</template>

<script setup lang="ts">
import { z } from 'zod'
import { productionCopy } from '~/locales/production'

const { locale, localePath, t } = useLocale()
const auth = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const email = ref('')
const password = ref('')
const busy = ref(false)
const error = ref<'invalid' | 'signInFailed' | 'unavailable'>()
const feedback = useTemplateRef<HTMLElement>('feedback')
const credentialsForm = useTemplateRef<HTMLFormElement>('credentialsForm')

if (import.meta.dev) {
  onMounted(async () => {
    if (!email.value) {
      const credentials = await $fetch<{ email: string; password: string }>('/v1/__dev/seed-login', { retry: 0 }).catch(() => undefined)
      if (credentials && !email.value && !password.value) {
        email.value = credentials.email
        password.value = credentials.password
      }
    }
  })
}

useHead(() => ({ title: `${t('signIn')} | ${t('administration')}` }))

async function submit() {
  if (busy.value) return
  const address = email.value.trim()
  const credential = password.value
  error.value = undefined
  if (!z.email().safeParse(address).success || !credential) {
    error.value = 'invalid'
  } else {
    busy.value = true
    try {
      if (await auth.signIn(address, credential)) {
        password.value = ''
        await navigateTo(localePath('/workspace'), { replace: true })
        return
      }
      error.value = 'unavailable'
    } catch (failure) {
      const code = adminFailure(failure)
      error.value = code === 'invalid' || code === 'expired' || code === 'forbidden' ? 'signInFailed' : 'unavailable'
    } finally {
      busy.value = false
    }
  }
  await nextTick()
  feedback.value?.focus()
}
</script>

<template>
  <div class="login-page">
    <DemoPageHeading :title="t('signIn')" :description="copy.intro" />
    <form ref="credentialsForm" class="production-form" novalidate :aria-busy="busy" @submit.prevent.stop="submit">
      <div v-if="error" ref="feedback" tabindex="-1" role="alert">
        <gcds-error-message message-id="login-error" :lang="locale">{{ copy[error] }}</gcds-error-message>
      </div>
      <gcds-input validate-on="other" input-id="login-email" name="email" :label="copy.email"
        type="email" autocomplete="username" required :value="email" :lang="locale"
        @gcdsInput="email = adminInput($event); error = undefined" @keydown.enter.prevent="credentialsForm?.requestSubmit()" />
      <gcds-input validate-on="other" input-id="login-password" name="password" :label="copy.password"
        type="password" autocomplete="current-password" required :value="password" :lang="locale"
        @gcdsInput="password = adminInput($event); error = undefined" @keydown.enter.prevent="credentialsForm?.requestSubmit()" />
      <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ t('signIn') }}</gcds-button></div>
    </form>
  </div>
</template>

<style scoped>
.login-page { max-width: min(100%, 47rem); }
</style>

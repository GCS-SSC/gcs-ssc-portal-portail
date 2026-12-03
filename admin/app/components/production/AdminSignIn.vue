<script setup lang="ts">
import { z } from 'zod'
import { agencyRole } from '~/domain/production'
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
const seedLoginSchema = z.object({
  email: z.email(),
  password: z.string(),
  personas: z.array(z.object({ email: z.email(), role: z.enum(['root', ...agencyRole.options]) })),
})
const seedLogin = ref<z.infer<typeof seedLoginSchema>>()
const selectedPersona = computed(() => {
  const credentials = seedLogin.value
  return credentials && credentials.password === password.value
    ? credentials.personas.find(persona => persona.email === email.value)?.email ?? ''
    : ''
})

if (import.meta.dev) {
  onMounted(async () => {
    const response = await $fetch<unknown>('/v1/__dev/seed-login', { retry: 0 }).catch(() => undefined)
    const credentials = seedLoginSchema.safeParse(response)
    if (!credentials.success) return
    seedLogin.value = credentials.data
    if (!email.value && !password.value) {
      email.value = credentials.data.email
      password.value = credentials.data.password
    }
  })
}

function selectPersona(event: Event) {
  if (!seedLogin.value || busy.value) return
  const address = adminInput(event)
  const selected = seedLogin.value.personas.find(persona => persona.email === address)
  if (!selected) return
  email.value = selected.email
  password.value = seedLogin.value.password
  error.value = undefined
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
      <gcds-select v-if="seedLogin" select-id="admin-persona" name="persona" :lang="locale"
        :label="copy.demoPersona" :value="selectedPersona" :disabled="busy" validate-on="other"
        :default-value="copy.selectDemoPersona" @gcdsChange="selectPersona">
        <option v-for="persona in seedLogin.personas" :key="persona.email" :value="persona.email">{{ copy[persona.role] }}</option>
      </gcds-select>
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

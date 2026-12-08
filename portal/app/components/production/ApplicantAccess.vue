<script setup lang="ts">
import { canonicalPagePath } from '../../../../shared/page-locales'
import { z } from 'zod'

const route = useRoute()
const { locale, portalPath, t } = usePortalLocale()
const { user, refresh } = useApplicantSession()
const signup = computed(() => route.query.mode === 'signup')
const title = computed(() => signup.value ? t('Create an account', 'Créer un compte') : t('Sign in', 'Se connecter'))
const form = ref<HTMLFormElement>()
const name = ref('')
const email = ref('')
const password = ref('')
const pending = ref(false)
const error = ref(false)
const seedLoginSchema = z.object({
  email: z.email(),
  password: z.string(),
  personas: z.array(z.object({ email: z.email(), name: z.string().min(1) })),
})
const seedLogin = ref<z.infer<typeof seedLoginSchema>>()
const isDev = import.meta.dev
const selectedPersona = computed(() => {
  const credentials = seedLogin.value
  return credentials && credentials.password === password.value
    ? credentials.personas.find(persona => persona.email === email.value)?.email ?? ''
    : ''
})

const destination = computed(() => route.hash.startsWith('#invitation=')
  ? { ...portalPath('/people-and-profile'), hash: route.hash }
  : portalPath('/home'))
const alternateMode = computed(() => ({
  path: route.path,
  query: { ...route.query, mode: signup.value ? 'signin' : 'signup' },
  hash: route.hash
}))

watch(signup, () => {
  error.value = false
  password.value = ''
})
if (import.meta.dev) {
  onMounted(async () => {
    const response = await $fetch<unknown>('/v1/__dev/seed-login', { retry: 0 }).catch(() => undefined)
    const credentials = seedLoginSchema.safeParse(response)
    if (!credentials.success) return
    seedLogin.value = credentials.data
    if (!signup.value && !email.value && !password.value) {
      email.value = credentials.data.email
      password.value = credentials.data.password
    }
  })
}

function selectPersona(event: Event) {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string' || !seedLogin.value || pending.value) return
  const selected = seedLogin.value.personas.find(persona => persona.email === event.detail)
  if (!selected) return
  email.value = selected.email
  password.value = seedLogin.value.password
  error.value = false
}

useHead(() => ({ title: title.value }))

async function submit() {
  if (pending.value || (signup.value && !form.value?.reportValidity())) return
  if (!signup.value && (!z.email().safeParse(email.value.trim()).success || !password.value)) {
    error.value = true
    return
  }
  pending.value = true
  error.value = false
  try {
    const body = { email: email.value.trim(), password: password.value }
    if (signup.value) {
      await $fetch('/v1/auth/sign-up/email', { method: 'POST', body: { ...body, name: name.value.trim() } })
    } else {
      await $fetch('/v1/auth/sign-in/email', { method: 'POST', body })
    }
    password.value = ''
    await refresh()
    if (!user.value) {
      error.value = true
      return
    }
    if (canonicalPagePath(route.path) === '/') await navigateTo(destination.value)
  } catch {
    error.value = true
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <DemoSignIn :title="title" :description="t('Access your organization’s agreements, submissions and funding applications.', 'Accédez aux ententes, aux soumissions et aux demandes de financement de votre organisation.')">
    <form ref="form" class="applicant-login-form" :novalidate="!signup" @submit.prevent.stop="submit">
      <gcds-error-message v-if="error" message-id="applicant-access-error" role="alert">
        {{ signup ? t('Account creation could not be completed. Check your information and try again.', 'La création du compte a échoué. Vérifiez vos renseignements et réessayez.') : t('Sign-in failed. Check your credentials and try again.', 'La connexion a échoué. Vérifiez vos identifiants et réessayez.') }}
      </gcds-error-message>
      <gcds-input v-if="signup" input-id="applicant-name" name="name" :label="t('Full name', 'Nom complet')" autocomplete="name" required :value="name" :lang="locale" @gcdsInput="name = $event.detail" />
      <gcds-input input-id="applicant-email" name="email" :label="t('Email address', 'Adresse courriel')" type="email" autocomplete="username" required :value="email" :lang="locale" @gcdsInput="email = $event.detail" />
      <gcds-input input-id="applicant-password" name="password" :label="t('Password', 'Mot de passe')" type="password" :autocomplete="signup ? 'new-password' : 'current-password'" :minlength="signup ? 12 : undefined" :maxlength="128" :hint="signup ? t('Use at least 12 characters.', 'Utilisez au moins 12 caractères.') : undefined" required :value="password" :lang="locale" @gcdsInput="password = $event.detail" />
      <div><gcds-button type="submit" :disabled="pending" :lang="locale">{{ title }}</gcds-button></div>
    </form>
    <NuxtLink :to="alternateMode">{{ signup ? t('Sign in', 'Se connecter') : t('Create an account', 'Créer un compte') }}</NuxtLink>
    <gcds-details v-if="isDev && !signup && seedLogin" class="login-demo-options" open
      :details-title="t('Choose a demo person', 'Choisir une personne fictive')" :lang="locale">
      <gcds-select select-id="applicant-persona" name="persona" :lang="locale"
        :label="t('Demo person', 'Personne fictive')" :value="selectedPersona" :disabled="pending"
        :default-value="t('Select a demo person', 'Sélectionner une personne fictive')" @gcdsChange="selectPersona">
        <option v-for="persona in seedLogin.personas" :key="persona.email" :value="persona.email">{{ persona.name }} · {{ persona.email }}</option>
      </gcds-select>
    </gcds-details>
  </DemoSignIn>
</template>

<style scoped>
.applicant-login-form {
  display: flex;
  flex-direction: column;
  gap: var(--gcds-spacing-300);
  margin-block: var(--gcds-spacing-400);
}
.login-demo-options { display: block; margin-top: var(--gcds-spacing-400); }
</style>

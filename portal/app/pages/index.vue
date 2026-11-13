<script setup lang="ts">
import { demoLoginAlias } from '~/domain'
const portal = usePortal()
const { state, person, ready } = portal
const { t, locale, localePath } = useLocale()
const route = useRoute()
const selectedPerson = ref('person-alex')
const email = ref('alex@example.test')
const error = ref(false)
const copy = computed(() => locale.value === 'fr' ? {
  email: 'Adresse courriel', password: 'Mot de passe de démonstration',
  passwordHint: 'Prérempli et non modifiable. Aucun mot de passe n’est nécessaire.',
  simulation: 'Connexion simulée. Utilisez un identifiant de démo généré. Aucune adresse courriel ni aucun mot de passe n’est conservé.',
  options: 'Choisir une personne fictive',
  unknownEmail: 'Utilisez l’adresse d’une personne fictive ci-dessous ou créez un compte de démonstration.'
} : {
  email: 'Email address', password: 'Demo password',
  passwordHint: 'Prefilled and read-only. No password is needed.',
  simulation: 'Simulated sign-in. Use a generated demo alias. No email address or password is stored.',
  options: 'Choose a demo person',
  unknownEmail: 'Use the address of a demo person below or create a demo account.'
})
const destination = computed(() => {
  const next = route.query.next
  return typeof next === 'string' && /^\/(home|agreements|funding|submissions|organizations|invitations)(\/|\?|$)/.test(next) && !next.includes('\\') ? next : '/home'
})
watch([ready, person], ([loaded, current]) => {
  if (loaded && current) void navigateTo(localePath(destination.value), { replace: true })
}, { immediate: true })
function select(event: Event) {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return
  const selected = state.value.people.find(option => option.id === event.detail)
  if (!selected) return
  selectedPerson.value = selected.id
  email.value = demoLoginAlias(selected.id)
  error.value = false
}
function updateEmail(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') email.value = event.detail
  error.value = false
}
function signIn() {
  const selected = state.value.people.find(option => demoLoginAlias(option.id).toLowerCase() === email.value.trim().toLowerCase())
  error.value = !selected || !portal.signIn(selected.id)
  if (!error.value) void navigateTo(localePath(destination.value))
}
useHead(() => ({ title: `${t('signIn')} | ${t('portal')}` }))
</script>

<template>
  <section class="login-page">
    <gcds-heading tag="h1">{{ t('signIn') }}</gcds-heading>
    <gcds-text>{{ t('signInIntro') }}</gcds-text>
    <form class="portal-form" novalidate @submit.prevent.stop="signIn">
      <gcds-error-message v-if="error" message-id="login-error" role="alert">{{ copy.unknownEmail }}</gcds-error-message>
      <gcds-input validate-on="other" input-id="login-email" name="login-email" :label="copy.email" type="email" autocomplete="off" required :value="email" :lang="locale" @gcdsInput="updateEmail" />
      <gcds-input input-id="login-password" name="login-password-demo" :label="copy.password" :hint="copy.passwordHint" type="password" autocomplete="off" readonly value="demonstration" :lang="locale" />
      <div class="form-actions">
        <gcds-button type="submit">{{ t('signIn') }}</gcds-button>
      </div>
      <p class="metadata login-simulation">{{ copy.simulation }}</p>
    </form>
    <gcds-text class="form-alternative">{{ t('noAccount') }} <NuxtLink :to="localePath('/register')">{{ t('register') }}</NuxtLink></gcds-text>
    <gcds-details class="login-demo-options" :details-title="copy.options" :lang="locale">
      <gcds-select select-id="login-person" name="login-person" :label="t('persona')" :value="selectedPerson" :lang="locale" @gcdsChange="select">
        <option v-for="option in state.people" :key="option.id" :value="option.id">{{ option.name }} · {{ demoLoginAlias(option.id) }}</option>
      </gcds-select>
    </gcds-details>
  </section>
</template>

<style scoped>
.login-simulation { margin: 0; }
.login-demo-options { display: block; margin-top: var(--gcds-spacing-400); }
</style>

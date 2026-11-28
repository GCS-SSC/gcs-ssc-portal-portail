<script setup lang="ts">
import { demoLoginAlias } from '~/domain/identity'

const en = {
  portal: 'GCS–SSC portal',
  signIn: 'Sign in',
  intro: 'Access your organization’s agreements, submissions and funding applications.',
  email: 'Email address',
  password: 'Demo password',
  passwordHint: 'Prefilled and read-only. No password is needed.',
  simulation: 'Simulated sign-in. Use a generated demo alias. No email address or password is stored.',
  unknownEmail: 'Use the email address of a demo person below.',
  options: 'Choose a demo person',
  persona: 'Demo person',
}
const fr: Record<keyof typeof en, string> = {
  portal: 'Portail GCS–SSC',
  signIn: 'Se connecter',
  intro: 'Accédez aux ententes, aux soumissions et aux demandes de financement de votre organisation.',
  email: 'Adresse courriel',
  password: 'Mot de passe de démonstration',
  passwordHint: 'Prérempli et non modifiable. Aucun mot de passe n’est nécessaire.',
  simulation: 'Connexion simulée. Utilisez un identifiant de démo généré. Aucune adresse courriel ni aucun mot de passe n’est conservé.',
  unknownEmail: 'Utilisez l’adresse courriel d’une personne fictive ci-dessous.',
  options: 'Choisir une personne fictive',
  persona: 'Personne fictive',
}

const { locale, portalPath } = usePortalLocale()
const { person, selectedId, resetVersion } = usePortalDemo()
const { members } = usePortalPeoplePreview()
const copy = computed(() => locale.value === 'fr' ? fr : en)
const email = ref(demoLoginAlias(selectedId.value))
const error = ref(false)

useHead(() => ({ title: `${copy.value.signIn} | ${copy.value.portal}` }))

watch(resetVersion, () => {
  email.value = demoLoginAlias(selectedId.value)
  error.value = false
})

function selectPerson(event: Event) {
  if (!(event instanceof CustomEvent)) return
  const selected = members.value.find(option => option.id === event.detail)
  if (!selected) return
  selectedId.value = selected.id
  email.value = demoLoginAlias(selected.id)
  error.value = false
}

function updateEmail(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') {
    email.value = event.detail
    error.value = false
  }
}

async function signIn() {
  const alias = email.value.trim().toLowerCase()
  const selected = members.value.find(option => demoLoginAlias(option.id) === alias)
  if (!selected) {
    error.value = true
    return
  }
  person.value = selected
  selectedId.value = selected.id
  email.value = demoLoginAlias(selected.id)
  error.value = false
  await navigateTo(portalPath('/home'))
}
</script>

<template>
  <div class="login-page">
    <PortalPageHeading :title="copy.signIn" :description="copy.intro" />
    <form class="portal-form" novalidate @submit.prevent.stop="signIn">
      <gcds-error-message v-if="error" message-id="login-error" role="alert">{{ copy.unknownEmail }}</gcds-error-message>
      <gcds-input validate-on="other" input-id="login-email" name="login-email" :label="copy.email" type="email" autocomplete="off" required :value="email" :lang="locale" @gcdsInput="updateEmail" />
      <gcds-input input-id="login-password" name="login-password-demo" :label="copy.password" :hint="copy.passwordHint" type="password" autocomplete="off" readonly value="demonstration" :lang="locale" />
      <div><gcds-button type="submit">{{ copy.signIn }}</gcds-button></div>
      <gcds-text>{{ copy.simulation }}</gcds-text>
    </form>
    <gcds-details class="login-demo-options" open :details-title="copy.options" :lang="locale">
      <gcds-select select-id="login-person" name="login-person" :label="copy.persona" :value="selectedId" :lang="locale" @gcdsChange="selectPerson">
        <option v-for="option in members" :key="option.id" :value="option.id">{{ option.name }} · {{ demoLoginAlias(option.id) }}</option>
      </gcds-select>
    </gcds-details>
  </div>
</template>

<script setup lang="ts">
const en = {
  portal: 'GCS–SSC Administration',
  signIn: 'Sign in',
  intro: 'Manage your funding agency’s programs, agreements and forms.',
  email: 'Email address',
  password: 'Demo password',
  passwordHint: 'Prefilled and read-only. No password is needed.',
  simulation: 'Simulated sign-in. Use a generated demo alias. No email address or password is stored.',
  unknownEmail: 'Use the email address of a demo person below.',
  options: 'Choose a demo person',
  persona: 'Demo person',
}
const fr: Record<keyof typeof en, string> = {
  portal: 'Administration GCS–SSC',
  signIn: 'Se connecter',
  intro: 'Gérez les programmes, les ententes et les formulaires de votre organisme de financement.',
  email: 'Adresse courriel',
  password: 'Mot de passe de démonstration',
  passwordHint: 'Prérempli et non modifiable. Aucun mot de passe n’est nécessaire.',
  simulation: 'Connexion simulée. Utilisez un identifiant de démo généré. Aucune adresse courriel ni aucun mot de passe n’est conservé.',
  unknownEmail: 'Utilisez l’adresse courriel d’une personne fictive ci-dessous.',
  options: 'Choisir une personne fictive',
  persona: 'Personne fictive',
}

const { locale, localePath } = useLocale()
const { actorOptions, selectActor } = useAdminTenancy()
const copy = computed(() => locale.value === 'fr' ? fr : en)
const alias = (id: string) => `admin-${id}@example.test`
const selectedId = ref(actorOptions.value.find(actor => actor.id === 'member-admin-manual')?.id ?? actorOptions.value[0]?.id ?? '')
const email = ref(selectedId.value ? alias(selectedId.value) : '')
const error = ref(false)
const options = computed(() => actorOptions.value.map(actor => ({ id: actor.id, label: `${actor.label} · ${alias(actor.id)}` })))

useHead(() => ({ title: `${copy.value.signIn} | ${copy.value.portal}` }))

function selectPerson(event: Event) {
  if (!(event instanceof CustomEvent)) return
  const actor = actorOptions.value.find(option => option.id === event.detail)
  if (!actor) return
  selectedId.value = actor.id
  email.value = alias(actor.id)
  error.value = false
}

function updateEmail(event: Event) {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return
  email.value = event.detail
  error.value = false
}

async function signIn() {
  const actor = actorOptions.value.find(option => alias(option.id) === email.value.trim().toLowerCase())
  error.value = !actor || !selectActor(actor.id)
  if (!error.value) await navigateTo(localePath('/workspace'))
}
</script>

<template>
  <DemoSignIn :copy="copy" :locale="locale" :email="email" :error="error"
    :selected-id="selectedId" :options="options"
    @update-email="updateEmail" @select-person="selectPerson" @submit="signIn" />
</template>

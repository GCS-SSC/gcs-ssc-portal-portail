<script setup lang="ts">
import { demoLoginAlias } from '~/domain'
const portal = usePortal()
const { locale, localePath } = useLocale()
const text = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const name = ref('')
const alias = computed(() => demoLoginAlias(`person-${portal.state.value.nextId}`))
const attempted = ref(false)
const failure = ref(false)
function value(event: Event) { return event instanceof CustomEvent && typeof event.detail === 'string' ? event.detail : '' }
async function register() {
  attempted.value = true
  failure.value = false
  if (!name.value.trim()) return
  if (portal.register({ name: name.value.trim() })) await navigateTo(localePath('/organizations/new'))
  else failure.value = true
}
</script>
<template>
  <div>
    <h1 class="page-heading">{{ text('Create a demo account', 'Créer un compte de démonstration') }}</h1>
    <p class="page-intro">{{ text('Registration is simulated in this browser. Use a fictional name. Your demo login alias is generated from an account ID; no email address or password is stored.', 'L’inscription est simulée dans ce navigateur. Utilisez un nom fictif. Votre identifiant de connexion de démo est généré à partir d’un numéro de compte; aucune adresse courriel ni aucun mot de passe n’est conservé.') }}</p>
    <gcds-error-message v-if="failure" message-id="register-action-error" :lang="locale" role="alert">{{ text('This account could not be created. Check the name or sign in with an existing demo person.', 'Ce compte n’a pas pu être créé. Vérifiez le nom ou connectez-vous avec un personnage existant.') }}</gcds-error-message>
    <form class="portal-form" novalidate @submit.prevent.stop="register">
      <gcds-input :lang="locale" validate-on="other" input-id="register-name" name="name" :label="text('Full name', 'Nom complet')" :value="name" required :error-message="attempted && !name.trim() ? text('Enter a name.', 'Entrez un nom.') : ''" @gcdsInput="name = value($event)" />
      <gcds-input input-id="register-alias" name="demo-alias" type="email" :label="text('Generated demo login alias', 'Identifiant de connexion de démo généré')" :hint="text('Use this fictional alias to return to your demo account. It is derived from the account ID, not stored as an email address.', 'Utilisez cet identifiant fictif pour revenir à votre compte de démo. Il est dérivé du numéro de compte et n’est pas conservé comme adresse courriel.')" :value="alias" readonly />
      <div class="form-actions"><gcds-button type="submit">{{ text('Create demo account', 'Créer un compte de démonstration') }}</gcds-button><NuxtLink :to="localePath('/')">{{ text('Back to sign in', 'Retour à la connexion') }}</NuxtLink></div>
    </form>
  </div>
</template>

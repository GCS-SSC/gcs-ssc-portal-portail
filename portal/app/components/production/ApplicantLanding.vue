<script setup lang="ts">
const { locale, portalPath, t } = usePortalLocale()
const { user } = useApplicantSession()
const title = computed(() => t('Organization portal', 'Portail des organisations'))
const steps = computed(() => [
  {
    title: t('Create your account', 'Créez votre compte'),
    text: t('Use your name and email address to get started securely.', 'Utilisez votre nom et votre adresse courriel pour commencer en toute sécurité.'),
  },
  {
    title: t('Set up an organization', 'Configurez une organisation'),
    text: t('Create an organization and become its first administrator and owner.', 'Créez une organisation et devenez son premier administrateur et propriétaire.'),
  },
  {
    title: t('Invite your team', 'Invitez votre équipe'),
    text: t('Share a secure invitation link and manage access as your team grows.', 'Partagez un lien d’invitation sécurisé et gérez les accès de votre équipe.'),
  },
])
const start = computed(() => user.value ? portalPath('/home') : portalPath('/', { mode: 'signup' }))
useHead(() => ({ title: title.value }))
</script>

<template>
  <div class="landing">
    <section aria-labelledby="landing-title">
      <gcds-heading id="landing-title" tag="h1">{{ title }}</gcds-heading>
      <gcds-text>{{ t('Set up your organization and manage the people who work with you across services and programs.',
        'Configurez votre organisation et gérez les personnes qui travaillent avec vous dans les services et programmes.') }}</gcds-text>
      <div class="start-actions">
        <NuxtLink :to="start" custom v-slot="{ href, navigate }">
          <gcds-button type="link" :href="href" :lang="locale" @click="navigate">
            {{ user ? t('Your organizations', 'Vos organisations') : t('Get started', 'Commencer') }}
            <span aria-hidden="true"> →</span>
          </gcds-button>
        </NuxtLink>
        <gcds-text v-if="!user">
          {{ t('Already have an account?', 'Vous avez déjà un compte?') }}
          <NuxtLink :to="portalPath('/', { mode: 'signin' })" custom v-slot="{ href, navigate }">
            <gcds-link :href="href" :lang="locale" @click="navigate">{{ t('Sign in', 'Se connecter') }}</gcds-link>
          </NuxtLink>
        </gcds-text>
      </div>
    </section>
    <section class="landing-process" aria-labelledby="getting-started">
      <gcds-heading id="getting-started" tag="h2">{{ t('A shared space for your organization', 'Un espace partagé pour votre organisation') }}</gcds-heading>
      <gcds-text text-role="secondary">{{ t('Start with an account. Bring your team together. Keep access in your hands.',
        'Créez un compte. Rassemblez votre équipe. Gardez le contrôle des accès.') }}</gcds-text>
      <ol class="steps" role="list">
        <li v-for="(step, index) in steps" :key="step.title">
          <span class="step-number" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
          <gcds-heading tag="h3" margin-top="0">{{ step.title }}</gcds-heading>
          <gcds-text>{{ step.text }}</gcds-text>
        </li>
      </ol>
    </section>
    <section class="help-strip" aria-labelledby="joining-organization">
      <gcds-heading id="joining-organization" tag="h2">{{ t('Joining an existing organization?', 'Vous rejoignez une organisation existante?') }}</gcds-heading>
      <gcds-text>{{ t('Ask an administrator to share an invitation link. Invitations are sent directly by your team.',
        'Demandez un lien d’invitation à un administrateur. Votre équipe partage les invitations directement.') }}</gcds-text>
    </section>
  </div>
</template>

<style scoped>
.landing { max-width: 1140px; }
.start-actions {
  margin-block: var(--gcds-spacing-400);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--gcds-spacing-300);
}
.landing-process { margin-top: var(--gcds-spacing-300); }
.steps {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--gcds-spacing-300);
  list-style: none;
  margin-block-start: var(--gcds-spacing-400);
  padding-inline-start: 0;
}
.steps > li {
  min-width: 0;
  border-top: var(--gcds-border-width-lg) solid var(--gcds-color-blue-700);
  padding-block-start: var(--gcds-spacing-200);
}
.step-number {
  display: block;
  color: var(--gcds-color-blue-700);
  font: var(--gcds-heading-h2-mobile);
  margin-block-end: var(--gcds-spacing-100);
}
.help-strip {
  border-top: var(--gcds-border-width-sm) solid var(--gcds-border-default);
  margin-top: var(--gcds-spacing-600);
  padding-top: var(--gcds-spacing-300);
}
@media (width >= 48em) {
  .steps { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .step-number { font: var(--gcds-heading-h2-desktop); }
}
</style>

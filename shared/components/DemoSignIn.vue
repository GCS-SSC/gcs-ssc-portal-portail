<script setup lang="ts">
defineProps<{
  copy: Record<'signIn' | 'intro' | 'email' | 'password' | 'passwordHint' | 'simulation' | 'unknownEmail' | 'options' | 'persona', string>
  locale: 'en' | 'fr'
  email: string
  error: boolean
  selectedId: string
  options: readonly { id: string; label: string }[]
}>()
const emit = defineEmits<{
  submit: []
  'update-email': [event: Event]
  'select-person': [event: Event]
}>()
</script>

<template>
  <div class="login-page">
    <DemoPageHeading :title="copy.signIn" :description="copy.intro" />
    <form class="portal-form" novalidate @submit.prevent.stop="emit('submit')">
      <gcds-error-message v-if="error" message-id="login-error" role="alert">{{ copy.unknownEmail }}</gcds-error-message>
      <gcds-input validate-on="other" input-id="login-email" name="login-email" :label="copy.email" type="email" autocomplete="off" required :value="email" :lang="locale" @gcdsInput="emit('update-email', $event)" />
      <gcds-input input-id="login-password" name="login-password-demo" :label="copy.password" :hint="copy.passwordHint" type="password" autocomplete="off" readonly value="demonstration" :lang="locale" />
      <div><gcds-button type="submit">{{ copy.signIn }}</gcds-button></div>
      <gcds-text>{{ copy.simulation }}</gcds-text>
    </form>
    <gcds-details class="login-demo-options" open :details-title="copy.options" :lang="locale">
      <gcds-select select-id="login-person" name="login-person" :label="copy.persona" :value="selectedId" :lang="locale" @gcdsChange="emit('select-person', $event)">
        <option v-for="option in options" :key="option.id" :value="option.id">{{ option.label }}</option>
      </gcds-select>
    </gcds-details>
  </div>
</template>

<style scoped>
.login-page { max-width: min(100%, 47rem); }
.portal-form {
  display: flex;
  flex-direction: column;
  gap: var(--gcds-spacing-300);
  margin-block: var(--gcds-spacing-400);
}
.login-demo-options { display: block; margin-top: var(--gcds-spacing-400); }
</style>

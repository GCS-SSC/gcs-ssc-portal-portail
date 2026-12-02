<script setup lang="ts">
defineProps<{ href?: string; lang?: 'en' | 'fr' }>()
const emit = defineEmits<{ activate: [] }>()
</script>

<template>
  <gcds-button :type="href ? 'link' : 'button'" :href="href" :lang="lang" size="small" class="demo-nav-account" :class="{ 'demo-nav-signout': !href }" @gcdsClick="emit('activate')"><slot /></gcds-button>
</template>

<style scoped>
.demo-nav-account {
  align-self: center;
  margin-inline-start: var(--gcds-spacing-300);
  margin-block-end: var(--gcds-spacing-100);
}
@media (width >= 48em) {
  .demo-nav-signout { margin-block-end: 0; }
}
@media (width < 48em) {
  .demo-nav-account { margin: var(--gcds-spacing-200) var(--gcds-spacing-300); }
}
</style>

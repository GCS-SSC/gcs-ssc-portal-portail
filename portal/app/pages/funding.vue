<script setup lang="ts">
const { locale } = usePortalLocale()
const title = computed(() => locale.value === 'fr' ? 'Financement' : 'Funding')
useHead(() => ({ title: title.value }))
</script>

<template>
  <PortalPageHeading
    :title="title"
    :description="locale === 'fr'
      ? 'Les occasions de financement et l’historique des demandes seront ajoutés à un prochain aperçu.'
      : 'Funding opportunities and application history will be added in a future preview.'"
  />
</template>

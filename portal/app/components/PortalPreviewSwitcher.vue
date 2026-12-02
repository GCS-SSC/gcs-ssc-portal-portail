<script setup lang="ts">
const { locale } = usePortalLocale()
const { options, active, select } = usePortalPreview()
const label = computed(() => locale.value === 'fr' ? 'État de l’aperçu' : 'Preview state')
async function change(event: Event, close: () => void) {
  if (!(event.target instanceof HTMLSelectElement)) return
  await select(event.target.value)
  close()
}
</script>

<template>
  <DemoPreviewPanel v-if="active" v-slot="{ close }" :label="label">
    <select id="portal-page-state" :aria-label="label" :value="active.id" @change="change($event, close)">
      <option v-for="option in options" :key="option.id" :value="option.id">{{ option.label[locale] }}</option>
    </select>
  </DemoPreviewPanel>
</template>

<style scoped>
select {
  display: block;
  margin-top: .5rem;
  max-width: 100%;
  font: inherit;
}
</style>

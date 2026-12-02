<script setup lang="ts">
const route = useRoute()
const { locale, portalPath } = usePortalLocale()
const { options, active, select } = usePortalPreview()
const label = computed(() => locale.value === 'fr' ? 'État de l’aperçu' : 'Preview state')
const journeyLabel = computed(() => locale.value === 'fr' ? 'Carte du parcours' : 'Journey map')
const journeyPath = computed(() => portalPath('/preview/journey', route.path.startsWith('/agreements/') && typeof route.params.id === 'string' ? { agreement: route.params.id } : {}))
async function change(event: Event, close: () => void) {
  if (!(event.target instanceof HTMLSelectElement)) return
  await select(event.target.value)
  close()
}
</script>

<template>
  <DemoPreviewPanel v-if="route.name !== 'preview-journey'" v-slot="{ close }"
    :label="label" :journey-label="journeyLabel" :journey-path="journeyPath">
    <select v-if="active" id="portal-page-state" :aria-label="label" :value="active.id" @change="change($event, close)">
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

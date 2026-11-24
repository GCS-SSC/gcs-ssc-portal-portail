<script setup lang="ts">
const { locale } = usePortalLocale()
const { options, active, select } = usePortalPreview()
const label = computed(() => locale.value === 'fr' ? 'État de l’aperçu' : 'Preview state')
const panel = useTemplateRef('panel')
const toggle = useTemplateRef('toggle')

async function change(event: Event) {
  if (!(event.target instanceof HTMLSelectElement)) return
  await select(event.target.value)
  close()
}

function close() {
  if (!panel.value?.open) return
  panel.value.open = false
  toggle.value?.focus()
}
</script>

<template>
  <details v-if="active" ref="panel" class="preview-switcher" @keydown.esc.stop="close">
    <summary ref="toggle">{{ label }}</summary>
    <select id="portal-page-state" :aria-label="label" :value="active.id" @change="change">
      <option v-for="option in options" :key="option.id" :value="option.id">{{ option.label[locale] }}</option>
    </select>
  </details>
</template>

<style scoped>
.preview-switcher {
  position: fixed;
  z-index: 5;
  inset-inline-end: .75rem;
  inset-block-end: .75rem;
  max-width: calc(100vw - 1.5rem);
  padding: .4rem .6rem;
  color: #fff;
  background: #26374a;
  border-radius: .3rem;
  font: 600 .8125rem/1.4 system-ui, sans-serif;
}

summary { cursor: pointer; }

select {
  display: block;
  margin-top: .5rem;
  max-width: 100%;
  font: inherit;
}
</style>

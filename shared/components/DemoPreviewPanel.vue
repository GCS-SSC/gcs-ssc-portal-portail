<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
defineProps<{ label: string; journeyLabel: string; journeyPath: RouteLocationRaw }>()
const panel = useTemplateRef<HTMLDetailsElement>('panel')
const toggle = useTemplateRef<HTMLElement>('toggle')

function close() {
  if (!panel.value?.open) return
  panel.value.open = false
  toggle.value?.focus()
}
</script>

<template>
  <details ref="panel" class="preview-switcher" @keydown.esc.stop="close">
    <summary ref="toggle">{{ label }}</summary>
    <slot :close="close" />
    <NuxtLink class="journey-link" :to="journeyPath" @click="close">{{ journeyLabel }}</NuxtLink>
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
.journey-link { display: block; color: #fff; padding-block: .5rem .125rem; }

</style>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  label: string
  items: { id: string; label: string; to: RouteLocationRaw }[]
  current: string
}>()
</script>

<template>
  <nav class="funding-tabs" :aria-label="label">
    <NuxtLink v-for="item in items" :key="item.id" :to="item.to"
      :aria-current="item.id === current ? 'page' : undefined">{{ item.label }}</NuxtLink>
  </nav>
  <section class="funding-tab-panel">
    <slot />
  </section>
</template>

<style scoped>
.funding-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: .25rem;
  border-bottom: 1px solid #b8bfc5;
  margin-block-start: 1.5rem;
}
.funding-tabs a {
  display: inline-flex;
  align-items: center;
  min-block-size: 44px;
  min-inline-size: 0;
  padding: .5rem .85rem;
  background: #f2f3f4;
}
.funding-tabs a[aria-current] {
  box-shadow: inset 0 -4px var(--gcds-link-default, #284162);
  background: #e8edf4;
  font-weight: 700;
  text-decoration: none;
}
.funding-tab-panel { padding: 1.5rem; border: 1px solid #b8bfc5; border-top: 0; }
.funding-tab-panel :slotted(h2) { margin-block-start: 0; }
@media (width < 32em) {
  .funding-tab-panel { padding: 1rem; }
}
</style>

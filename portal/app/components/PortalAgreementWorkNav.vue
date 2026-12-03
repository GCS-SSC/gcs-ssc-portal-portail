<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  label: string
  items: { label: string; current?: boolean; to?: RouteLocationRaw }[]
}>()
</script>

<template>
  <nav class="work-nav" :aria-label="label">
    <strong>{{ label }}</strong>
    <ul>
      <li v-for="item in items" :key="item.label">
        <NuxtLink v-if="item.to" :to="item.to" custom v-slot="{ href, navigate }">
          <a :href="href ?? undefined" :aria-current="item.current ? 'page' : undefined" @click="navigate">{{ item.label }}</a>
        </NuxtLink>
        <span v-else class="pending-link">{{ item.label }}</span>
      </li>
    </ul>
    <slot />
  </nav>
</template>

<style scoped>
.work-nav { font: var(--gcds-nav-link-font); }
ul { list-style: none; margin: var(--gcds-side-nav-heading-margin) 0 0; padding: 0; }
li > * { display: block; padding: var(--gcds-nav-link-side-nav-padding); }
strong { display: block; font: var(--gcds-side-nav-heading-font); padding: var(--gcds-side-nav-heading-padding); }
li a { text-underline-offset: var(--gcds-nav-link-default-underline-offset); }
li a:hover { background: var(--gcds-nav-link-side-nav-hover-background); }
.pending-link { color: var(--gcds-link-default, #1f497a); text-decoration: underline; }
[aria-current="page"] { background: var(--gcds-nav-link-active-background); border-inline-start: var(--gcds-nav-link-border-width) solid var(--gcds-nav-link-active-border-color); font-weight: 700; text-decoration: none; }
</style>

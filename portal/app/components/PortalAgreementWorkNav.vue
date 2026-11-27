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
  </nav>
</template>

<style scoped>
.work-nav { font: var(--gcds-font-text-small); }
ul { list-style: none; margin: .5rem 0 0; padding: 0; }
li > * { display: block; padding: .5rem .625rem; }
strong { display: block; padding-inline: .625rem; }
.pending-link { color: var(--gcds-link-default, #1f497a); text-decoration: underline; }
[aria-current="page"] { background: #dae6f5; border-inline-start: 3px solid #26374a; font-weight: 700; text-decoration: none; }
</style>

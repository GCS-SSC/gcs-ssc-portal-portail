<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  title: string
  description?: string
  to?: RouteLocationRaw
  facts?: [string, string][]
  status?: string
}>()
</script>

<template>
  <article class="funding-result">
    <h3><NuxtLink v-if="to" :to="to">{{ title }}</NuxtLink><template v-else>{{ title }}</template></h3>
    <p v-if="status" class="funding-closed">{{ status }}</p>
    <p v-if="description">{{ description }}</p>
    <dl v-if="facts?.length" class="funding-facts">
      <div v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
    </dl>
    <slot />
  </article>
</template>

<style scoped>
.funding-result { overflow-wrap: anywhere; margin-block: 2rem 3rem; }
.funding-result h3 { margin-block-end: .75rem; }
.funding-closed { font-weight: 700; }
.funding-facts { margin-block: 1.25rem; }
.funding-facts div {
  display: grid;
  grid-template-columns: minmax(8rem, 2fr) minmax(0, 3fr);
  gap: .75rem;
  border-bottom: 1px solid #d5d9dd;
  padding-block: .55rem;
}
.funding-facts dt { font-weight: 600; }
.funding-facts dd { margin: 0; }
@media (width < 32em) {
  .funding-facts div { grid-template-columns: minmax(0, 1fr); gap: .15rem; }
}
</style>

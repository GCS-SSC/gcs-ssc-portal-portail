<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  title: string
  description?: string
  to: RouteLocationRaw
  facts: [string, string][]
  status?: string
}>()
</script>

<template>
  <article class="funding-result">
    <h3><NuxtLink :to="to">{{ title }}</NuxtLink></h3>
    <p v-if="status" class="funding-closed">{{ status }}</p>
    <p v-if="description">{{ description }}</p>
    <dl class="funding-facts">
      <div v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
    </dl>
  </article>
</template>

<style scoped>
.funding-result { margin-block: 2rem 3rem; }
.funding-result h3 { margin-block-end: .75rem; }
.funding-closed { font-weight: 700; }
</style>

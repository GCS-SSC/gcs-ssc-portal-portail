<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  title: string
  status: string
  accepted?: boolean
  draft?: boolean
  headingTag?: 'h3' | 'h4'
  next?: string
  note: string
  metadata: string
  viewLabel: string
  to: RouteLocationRaw
}>()
</script>

<template>
  <article class="work-record">
    <div class="record-header">
      <component :is="headingTag ?? 'h4'" class="record-title"><NuxtLink :to="to">{{ title }}</NuxtLink></component>
      <span class="status" :class="{ accepted, draft }">{{ status }}</span>
    </div>
    <p v-if="next">{{ next }}</p>
    <p>{{ note }}</p>
    <p v-if="metadata">{{ metadata }}</p>
    <NuxtLink class="work-record-link" :to="to">{{ viewLabel }}</NuxtLink>
  </article>
</template>

<style>
.financial-history { list-style: none; margin: 0; padding: 0; }
.financial-history > li + li > .work-record { padding-top: 2.5rem; }
.financial-history > li:last-child > .work-record { border-bottom: 0; }
</style>

<style scoped>
.work-record { border-bottom: 1px solid #d6d9dc; padding: 1rem 0 2.5rem; font: var(--gcds-font-text-small); }
.record-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: .5rem; }
.status { background: #dae6f5; color: #26374a; padding: .15rem .5rem; }
.draft { background: #eee; color: var(--gcds-text-primary); }
.accepted { background: #d6f1df; color: #155735; }
.work-record a { font-weight: 700; }
.record-title { min-inline-size: 0; overflow-wrap: anywhere; margin: 0; font: var(--gcds-font-text); }
p { margin: .25rem 0 .5rem; overflow-wrap: anywhere; }
</style>

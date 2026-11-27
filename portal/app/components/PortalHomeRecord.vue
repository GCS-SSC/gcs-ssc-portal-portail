<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  title: string
  context: string
  metadata: string
  status: { label: string; tone: 'attention' | 'draft' | 'submitted' }
  note?: string
  to: RouteLocationRaw
}>()
</script>

<template>
  <article class="home-record">
    <div class="record-heading">
      <gcds-heading tag="h3" margin-bottom="0"><NuxtLink :to="to">{{ title }}</NuxtLink></gcds-heading>
      <span class="record-status" :class="status.tone">{{ status.label }}</span>
    </div>
    <p class="secondary">{{ context }}</p>
    <p v-if="note">{{ note }}</p>
    <p class="secondary">{{ metadata }}</p>
  </article>
</template>

<style scoped>
.home-record {
  border-bottom: 1px solid #d6d9dc;
  padding-bottom: var(--gcds-spacing-300);
  font: var(--gcds-font-text-small);
  overflow-wrap: anywhere;
}

.record-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--gcds-spacing-100);
}

.record-heading gcds-heading {
  --gcds-heading-h3-desktop: var(--gcds-heading-h6-desktop);
  --gcds-heading-h3-mobile: var(--gcds-heading-h6-mobile);
}

.record-status { padding: .125rem .625rem; }
.attention { background: #fff2cc; color: #604700; }
.draft { background: #f1f2f3; }
.submitted { background: #dceafa; color: #1c354b; }

p { margin: var(--gcds-spacing-100) 0 0; }
.secondary { color: var(--gcds-text-secondary); }
</style>

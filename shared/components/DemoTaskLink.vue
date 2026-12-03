<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
defineProps<{ to: RouteLocationRaw; title: string; description: string }>()
</script>

<template>
  <div>
    <NuxtLink class="task-title" :to="to">{{ title }}</NuxtLink>
    <gcds-text margin-bottom="0" size="small">{{ description }}</gcds-text>
  </div>
</template>

<style scoped>
.task-title {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-weight: 700;
}
</style>

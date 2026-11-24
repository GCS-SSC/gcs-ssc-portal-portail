<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  lang: 'en' | 'fr'
  items: { label: string; to: RouteLocationRaw }[]
}>()
</script>

<template>
  <gcds-breadcrumbs :lang="lang" hide-canada-link>
    <NuxtLink v-for="item in items" :key="item.label" v-slot="{ href, navigate }" :to="item.to" custom>
      <gcds-breadcrumbs-item :href="href ?? undefined" @click="navigate">{{ item.label }}</gcds-breadcrumbs-item>
    </NuxtLink>
  </gcds-breadcrumbs>
</template>

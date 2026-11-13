<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'
const pageKey = (location: RouteLocationNormalizedLoaded) => location.path
</script>

<template>
  <NuxtLayout><NuxtPage :page-key="pageKey" /></NuxtLayout>
</template>

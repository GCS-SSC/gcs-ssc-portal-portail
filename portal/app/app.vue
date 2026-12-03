<script setup lang="ts">
import { canonicalPagePath } from '../../shared/page-locales'
</script>

<template>
  <NuxtLayout>
    <NuxtPage :page-key="route => canonicalPagePath(route.path)" />
  </NuxtLayout>
</template>

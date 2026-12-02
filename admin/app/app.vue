<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import AdminSignIn from '~/components/production/AdminSignIn.vue'
import AdminWorkspace from '~/components/production/AdminWorkspace.vue'

const production = isProductionAdmin()
function workspaceSection(path: string) {
  switch (path.split('/')[1]) {
    case 'workspace': return 'workspace'
    case 'access': return 'access'
    case 'funding': return 'funding'
    case 'organizations': return 'organizations'
    case 'forms': return 'forms'
    default: return 'unavailable'
  }
}
const pageKey = (location: RouteLocationNormalizedLoaded) => location.path
</script>

<template>
  <NuxtLayout v-if="production" name="production">
    <NuxtPage :page-key="pageKey">
      <template #default="{ route }">
        <AdminSignIn v-if="route.path === '/'" />
        <AdminWorkspace v-else :section="workspaceSection(route.path)" />
      </template>
    </NuxtPage>
  </NuxtLayout>
  <NuxtLayout v-else><NuxtPage :page-key="pageKey" /></NuxtLayout>
</template>

<script setup lang="ts">
import { canonicalPagePath } from '../../shared/page-locales'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import AdminSignIn from '~/components/production/AdminSignIn.vue'
import AdminWorkspace from '~/components/production/AdminWorkspace.vue'

function workspaceSection(path: string) {
  switch (path.split('/')[1]) {
    case 'workspace': return 'workspace'
    case 'access-log': return 'access-log'
    case 'audit': return 'audit'
    case 'access': return 'access'
    case 'funding': return 'funding'
    case 'organizations': return 'organizations'
    case 'forms': return 'forms'
    default: return 'unavailable'
  }
}
const pageKey = (location: RouteLocationNormalizedLoaded) => canonicalPagePath(location.path)
</script>

<template>
  <NuxtLayout name="production">
    <NuxtPage :page-key="pageKey">
      <template #default="{ route }">
        <AdminSignIn v-if="canonicalPagePath(route.path) === '/'" />
        <AdminWorkspace v-else :section="workspaceSection(canonicalPagePath(route.path))" />
      </template>
    </NuxtPage>
  </NuxtLayout>
</template>

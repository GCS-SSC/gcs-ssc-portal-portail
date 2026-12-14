<script setup lang="ts">
import { isUnavailableFormsRoute } from '../shared/form-navigation'
import { canonicalPagePath } from '../../shared/page-locales'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import AdminSignIn from '~/components/production/AdminSignIn.vue'
import AdminWorkspace from '~/components/production/AdminWorkspace.vue'

function workspaceSection(location: RouteLocationNormalizedLoaded) {
  const path = canonicalPagePath(location.path)
  if (isUnavailableFormsRoute(path, location.query)) return 'unavailable'
  switch (path.split('/')[1]) {
    case 'home': return 'home'
    case 'access-log': return 'access-log'
    case 'audit': return 'audit'
    case 'access': return 'access'
    case 'configuration': return 'configuration'
    case 'funding': return 'funding'
    case 'opportunities': return 'opportunities'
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
        <AdminWorkspace v-else :section="workspaceSection(route)" />
      </template>
    </NuxtPage>
  </NuxtLayout>
</template>

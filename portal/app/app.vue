<script setup lang="ts">
import ApplicantPage from '~/components/production/ApplicantPage.vue'

const production = usePortalProduction()
</script>

<template>
  <NuxtLayout>
    <NuxtPage v-if="production">
      <ApplicantPage />
    </NuxtPage>
    <NuxtPage v-else />
  </NuxtLayout>
</template>

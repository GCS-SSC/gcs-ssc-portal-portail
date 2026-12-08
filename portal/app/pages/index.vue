<script setup lang="ts">
import ApplicantLanding from '~/components/production/ApplicantLanding.vue'
import ApplicantPage from '~/components/production/ApplicantPage.vue'

const route = useRoute()
const access = computed(() => route.query.mode === 'signin' || route.query.mode === 'signup' || route.hash.startsWith('#invitation='))
</script>

<template>
  <ApplicantPage v-if="access" view="entry" />
  <ApplicantLanding v-else />
</template>

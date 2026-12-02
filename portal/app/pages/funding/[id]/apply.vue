<script setup lang="ts">
import { applicationPreview } from '~/preview/funding'

definePageMeta({ designPreview: { options: applicationPreview } })
const route = useRoute()
const applicationId = computed(() => typeof route.params.id === 'string' ? route.params.id : undefined)
</script>

<template>
  <PortalFormWorkspace :application-id="applicationId" />
</template>

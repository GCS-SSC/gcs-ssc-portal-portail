<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { applicationPreview } from '~/preview/funding'

definePageMeta({ designPreview: { options: applicationPreview } })
const route = useRoute()
const applicationId = computed(() => typeof route.params.id === 'string' ? readRouteId('opportunity', route.params.id) : undefined)
</script>

<template>
  <PortalFormWorkspace :application-id="applicationId" />
</template>

<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <gcds-heading tag="h1">{{ title }}</gcds-heading>
  <gcds-text v-if="description">{{ description }}</gcds-text>
</template>

<style scoped>
gcds-heading { overflow-wrap: anywhere; }
</style>

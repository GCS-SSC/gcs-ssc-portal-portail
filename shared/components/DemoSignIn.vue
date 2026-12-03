<script setup lang="ts">
defineProps<{ title: string; description: string }>()
</script>

<template>
  <div class="login-page">
    <DemoPageHeading :title="title" :description="description" />
    <slot />
  </div>
</template>

<style scoped>
.login-page { max-width: min(100%, 47rem); }
</style>

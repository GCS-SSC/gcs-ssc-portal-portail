<script setup lang="ts">
defineProps<{
  organization: string
  person: string
  label: string
  compact?: boolean
}>()
</script>

<template>
  <div class="portal-context" :class="{ compact }" role="group" :aria-label="label">
    <strong>{{ organization }}</strong>
    <span>{{ person }}</span>
  </div>
</template>

<style scoped>
.portal-context {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--gcds-spacing-100) var(--gcds-spacing-300);
  padding-bottom: var(--gcds-spacing-150);
  margin-bottom: var(--gcds-spacing-400);
  border-bottom: 1px solid #d6d9dc;
  font: var(--gcds-font-text-small);
}

.compact { margin-bottom: var(--gcds-spacing-100); }

span { color: var(--gcds-text-secondary); }
</style>

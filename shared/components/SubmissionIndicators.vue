<script setup lang="ts">
defineProps<{
  stateLabel: string
  statusLabel?: string
  colour?: 'neutral' | 'blue' | 'green' | 'amber' | 'red'
  pendingLabel?: string
  terminalLabel?: string
}>()
</script>

<template>
  <p class="submission-indicators">
    <span>{{ stateLabel }}</span>
    <span v-if="statusLabel" class="submission-badge" :data-colour="colour">{{ statusLabel }}</span>
    <span v-if="pendingLabel">{{ pendingLabel }}</span>
    <span v-if="terminalLabel">{{ terminalLabel }}</span>
  </p>
</template>

<style scoped>
.submission-indicators { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem; }
.submission-badge { background: #e9e9eb; color: #252527; border-radius: 0.25rem; padding: 0.1rem 0.5rem; }
.submission-badge[data-colour='blue'] { background: #dbeafe; color: #163864; }
.submission-badge[data-colour='green'] { background: #dcfce7; color: #14472b; }
.submission-badge[data-colour='amber'] { background: #fff1cb; color: #513701; }
.submission-badge[data-colour='red'] { background: #fee2e2; color: #661d24; }
</style>

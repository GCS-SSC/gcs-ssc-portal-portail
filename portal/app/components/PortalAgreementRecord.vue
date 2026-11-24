<script setup lang="ts">
defineProps<{
  title: string
  status: string
  accepted?: boolean
  next: string
  note: string
  metadata: string
  viewLabel: string
}>()
defineEmits<{ view: [] }>()
</script>

<template>
  <article class="work-record">
    <div class="record-header">
      <h4><PortalTextAction @activate="$emit('view')">{{ title }}</PortalTextAction></h4>
      <span class="status" :class="{ accepted }">{{ status }}</span>
    </div>
    <p>{{ next }}</p>
    <p>{{ note }}</p>
    <p>{{ metadata }}</p>
    <PortalTextAction @activate="$emit('view')">{{ viewLabel }}</PortalTextAction>
  </article>
</template>

<style scoped>
.work-record { border-bottom: 1px solid #d6d9dc; padding: 1rem 0 2.5rem; font: var(--gcds-font-text-small); }
.work-record + .work-record { padding-top: 2.5rem; }
.record-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: .5rem; }
.status { background: #dae6f5; color: #26374a; padding: .15rem .5rem; }
.accepted { background: #d6f1df; color: #155735; }
h4 { margin: 0; font: var(--gcds-font-text); }
p { margin: .25rem 0 .5rem; }
</style>

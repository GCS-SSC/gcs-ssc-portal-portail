<script setup lang="ts">
defineProps<{ withBreadcrumbs?: boolean }>()
const main = ref<HTMLElement | null>(null)
defineExpose({ focus: () => main.value?.focus() })
</script>

<template>
  <div class="demo-main" :class="{ 'with-breadcrumbs': withBreadcrumbs }">
    <gcds-container layout="page">
      <main id="main-content" ref="main" tabindex="-1"><slot /></main>
    </gcds-container>
  </div>
</template>

<style scoped>
.demo-main {
  flex: 1;
  padding-block: var(--gcds-spacing-200) var(--gcds-spacing-800);
  margin-top: calc(-1 * var(--gcds-spacing-400));
}
.with-breadcrumbs { margin-top: 0; padding-block-start: 0; }
</style>

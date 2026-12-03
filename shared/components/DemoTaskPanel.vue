<template>
  <div class="task-panel"><slot /></div>
</template>

<style scoped>
.task-panel {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: var(--gcds-spacing-300);
  padding: var(--gcds-spacing-300);
  border-top: 3px solid #26374a;
  background: var(--gcds-bg-light);
}

</style>

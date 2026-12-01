<script setup lang="ts">
defineProps<{ problem: 'recovered' | 'unavailable' | null }>()
const { t } = useFundingDisplay()
</script>

<template>
  <p v-if="problem" role="status" class="funding-storage">
    {{ problem === 'recovered'
      ? t('Saved application data could not be read. The demo applications were restored.', 'Les demandes enregistrées n’ont pas pu être lues. Les demandes de démonstration ont été rétablies.')
      : t('Browser storage is unavailable. Changes are available until you reload this page.', 'Le stockage du navigateur est inaccessible. Les changements sont disponibles jusqu’au rechargement de cette page.') }}
  </p>
</template>

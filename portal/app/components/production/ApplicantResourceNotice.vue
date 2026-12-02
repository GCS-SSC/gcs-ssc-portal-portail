<script setup lang="ts">
defineProps<{ state: 'loading' | 'unavailable' | 'error' }>()
defineEmits<{ retry: [] }>()

const { t, locale } = usePortalLocale()
</script>

<template>
  <p v-if="state === 'loading'" role="status">{{ t('Loading…', 'Chargement…') }}</p>
  <gcds-notice v-else :lang="locale" :notice-role="state === 'error' ? 'danger' : 'info'" notice-title-tag="h2"
    :notice-title="state === 'error' ? t('Could not load this page', 'Impossible de charger cette page') : t('This record is unavailable', 'Cet enregistrement est indisponible')">
    <p v-if="state === 'unavailable'">{{ t('Check the selected organization or ask its owner for access.', 'Vérifiez l’organisation sélectionnée ou demandez l’accès à son propriétaire.') }}</p>
    <gcds-button v-else button-role="secondary" :lang="locale" @click="$emit('retry')">{{ t('Try again', 'Réessayer') }}</gcds-button>
  </gcds-notice>
</template>

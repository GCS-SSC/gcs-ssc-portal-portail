<script setup lang="ts">
defineProps<{ locale: 'en' | 'fr'; label: string; home: string }>()
const emit = defineEmits<{ 'home-click': [event: Event] }>()
</script>

<template>
  <gcds-top-nav :lang="locale" :label="label" alignment="end">
    <gcds-nav-link slot="home" :href="home" @click="emit('home-click', $event)">{{ label }}</gcds-nav-link>
    <slot />
  </gcds-top-nav>
</template>

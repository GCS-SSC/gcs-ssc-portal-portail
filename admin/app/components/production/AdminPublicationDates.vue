<script setup lang="ts">
import { audienceCopy } from '~/locales/opportunityAudience'

const props = defineProps<{ opensAt: string; closesAt: string; publishedAt?: string }>()
const { locale } = useLocale()
const dates = computed(() => {
  const copy = audienceCopy[locale.value]
  return [
    { label: copy.opens, value: props.opensAt },
    { label: copy.closes, value: props.closesAt },
    ...(props.publishedAt ? [{ label: copy.published, value: props.publishedAt }] : []),
  ]
})
const formatter = computed(() => new Intl.DateTimeFormat(locale.value + '-CA', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
}))
</script>

<template>
  <dl class="publication-dates">
    <div v-for="date in dates" :key="date.label">
      <dt>{{ date.label }}</dt>
      <dd><time :datetime="date.value">{{ formatter.format(new Date(date.value)) }} UTC</time></dd>
    </div>
  </dl>
</template>

<style scoped>
.publication-dates {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
  gap: 1rem;
  margin: 1.25rem 0;
}
dt { font-weight: 600; }
dd { margin: .125rem 0 0; }
</style>

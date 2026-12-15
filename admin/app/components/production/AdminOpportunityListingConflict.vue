<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import { languages } from '~/domain/opportunityListing'
import type { ListingDraft, ListingField, ListingPart } from '~/domain/opportunityListing'
import { listingCopy } from '~/locales/opportunityListing'

const props = defineProps<{
  field: ListingField; part: ListingPart; mine: ListingDraft; latest: ListingDraft
  myFunder?: string; savedFunder?: string
}>()
const emit = defineEmits<{ choose: [choice: 'mine' | 'latest'] }>()
const { locale } = useLocale()
const copy = computed(() => listingCopy[locale.value])
const versions = computed(() => [
  { choice: 'mine', values: props.mine, funder: props.myFunder, action: copy.value.keepMine },
  { choice: 'latest', values: props.latest, funder: props.savedFunder, action: copy.value.keepLatest },
] as const)
const label = computed(() => {
  const part = props.part
  if (part === 'opensAt' || part === 'closesAt') return copy.value[part] + ' (UTC)'
  if (part === 'links') return copy.value.links
  if (part === 'en' || part === 'fr') return copy.value[props.field] + ' — ' + copy.value[part]
  return copy.value[props.field]
})
</script>

<template>
  <section aria-labelledby="listing-choice">
    <h3 id="listing-choice" tabindex="-1" aria-describedby="listing-part">{{ copy.resolve }}</h3>
    <p id="listing-part"><strong>{{ label }}</strong></p>
    <p>{{ part === 'rows' || part === 'links' ? copy.listChoice : copy.compare }}</p>
    <div v-for="{ choice, values, funder, action } in versions" :key="choice" class="version">
      <h4>{{ copy[choice] }}</h4>
      <p v-if="part === 'en' || part === 'fr'" :lang="part">{{ values.rows[0]?.[part] || copy.missing }}</p>
      <template v-else-if="part === 'links'">
        <ol v-if="values.links.length">
          <li v-for="(link, index) in values.links" :key="index">
            <span v-for="lang in languages" :key="lang" :lang="lang">{{ link.label[lang] }}</span>
            {{ link.url }}
          </li>
        </ol>
        <p v-else>{{ copy.missing }}</p>
      </template>
      <ol v-else-if="part === 'rows'">
        <li v-for="(row, index) in values.rows" :key="index">
          <span v-for="lang in languages" :key="lang" :lang="lang">{{ row[lang] }}</span>
        </li>
      </ol>
      <template v-else-if="part === 'support'">
        <p v-if="values.supportSkipped">{{ copy.skipped }}</p>
        <p v-else><span v-for="lang in languages" :key="lang" :lang="lang">{{ values.rows[0]?.[lang] }}</span></p>
      </template>
      <p v-else-if="part === 'funderId'">{{ funder }} {{ values.funderId ? displayRecordId('agency', values.funderId) : copy.missing }}</p>
      <p v-else>{{ values[part] || copy.missing }}</p>
      <gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="emit('choose', choice)">{{ action }}</gcds-button>
    </div>
  </section>
</template>

<style scoped>
.version { border-top: var(--gcds-border-width-sm) solid var(--gcds-border-default); padding-block: 1rem; }
.version h4 { margin: 0; }
.version p, .version span { display: block; white-space: pre-wrap; }
</style>

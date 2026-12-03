<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import type { FundingRecord } from '~/domain/agencyFunding'
import { fundingCopy } from '~/locales/funding'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ records: readonly Readonly<FundingRecord>[]; locale: 'en' | 'fr'; recordPath: (id: string) => string }>()
const copy = computed(() => fundingCopy[props.locale])
const browse = computed(() => productionCopy[props.locale])
const route = useRoute()
const router = useRouter()
const applied = computed(() => typeof route.query.programSearch === 'string' ? route.query.programSearch.slice(0, 120) : '')
const search = ref(applied.value)
watch(applied, value => { search.value = value })
const pageSize = 25
const matches = computed(() => props.records.filter(item =>
  [item.title.en, item.title.fr, item.id, displayRecordId('record', item.id)]
    .some(value => value.toLowerCase().includes(applied.value.toLowerCase()))))
const page = computed(() => {
  const requested = typeof route.query.programPage === 'string' ? Number(route.query.programPage) : 1
  return Number.isSafeInteger(requested) ? Math.min(Math.max(1, requested), Math.max(1, Math.ceil(matches.value.length / pageSize))) : 1
})
const results = computed(() => matches.value.slice((page.value - 1) * pageSize, page.value * pageSize))

const resultList = useTemplateRef<HTMLUListElement>('resultList')

async function turn(nextPage: number, query = applied.value, focusResults = false) {
  await router.replace({ query: { ...route.query, programSearch: query || undefined, programPage: nextPage > 1 ? String(nextPage) : undefined } })
  if (focusResults) {
    await nextTick()
    resultList.value?.querySelector('a')?.focus()
  }
}
</script>

<template>
  <form v-if="records.length" class="production-actions catalogue-search" @submit.prevent="turn(1, search.trim())">
    <gcds-input input-id="manual-catalogue-search" name="manual-catalogue-search" :label="browse.searchCatalogue"
      :lang="locale" :value="search" maxlength="120" validate-on="other" @gcdsInput="search = adminInput($event)" />
    <gcds-button type="submit" :lang="locale">{{ browse.search }}</gcds-button>
  </form>
  <nav v-if="page > 1 || matches.length > pageSize" class="production-actions catalogue-pager" :aria-label="browse.fundingPages">
    <gcds-button v-if="page > 1" :lang="locale" button-role="secondary" @gcdsClick="turn(page - 1, applied, true)">{{ browse.previousPage }}</gcds-button>
    <span>{{ browse.pageNumber }} {{ page }}</span>
    <gcds-button v-if="page * pageSize < matches.length" :lang="locale" button-role="secondary" @gcdsClick="turn(page + 1, applied, true)">{{ browse.nextPage }}</gcds-button>
  </nav>
  <p v-if="!results.length" class="empty" role="status">{{ applied ? browse.noFundingMatches : copy.empty }}</p>
  <ul v-else ref="resultList" class="records">
    <li v-for="item in results" :key="item.id">
      <NuxtLink :to="recordPath(item.id)">{{ item.title[locale] }}</NuxtLink>
    </li>
  </ul>
</template>

<style scoped>
.catalogue-search { align-items: end; margin-block: var(--gcds-spacing-200); }
.catalogue-search gcds-input { --gcds-input-margin: 0; min-inline-size: 0; }
.empty { color: var(--gcds-text-secondary); padding-block: var(--gcds-spacing-200); border-block-start: 1px solid var(--gcds-border-default); }
.records { list-style: none; margin: 0; padding: 0; }
.records > li { border-block-start: 1px solid var(--gcds-border-default); padding-block: var(--gcds-spacing-150); }
.records a { display: inline-flex; align-items: center; min-block-size: 44px; overflow-wrap: anywhere; }
.catalogue-pager { margin-block-end: var(--gcds-spacing-200); }
</style>

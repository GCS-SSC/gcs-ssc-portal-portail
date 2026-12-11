<script setup lang="ts">
import { z } from 'zod'
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import FundingResults from '~/components/funding/FundingResults.vue'
import { agencyBusinessPath, bilingualName } from '~/domain/production'
import { productionCopy } from '~/locales/production'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; group?: string; revision?: number }>()
const emit = defineEmits<{ programTitle: [z.infer<typeof bilingualName> | null] }>()
const route = useRoute()
const router = useRouter()
const { locale, localePath } = useLocale()
const countLabel = computed(() => locale.value === 'fr' ? 'Résultats sur cette page' : 'Results on this page')
const copy = computed(() => productionCopy[locale.value])
const streamEntry = z.object({ id: z.string(), title: bilingualName.nullable() })
const entry = z.object({
  id: z.string(),
  title: bilingualName.nullable(),
  imported: z.boolean(),
  streams: z.array(streamEntry),
})
const folders = z.object({ items: z.array(entry), hasMore: z.boolean(), programTitle: bilingualName.nullable() })
const result = shallowRef<z.infer<typeof folders>>()
const busy = ref(false)
const failure = ref<ReturnType<typeof adminFailure>>()
let requestNumber = 0
const searchKey = props.group ? 'streamSearch' : 'catalogueSearch'
const pageKey = props.group ? 'streamPage' : 'cataloguePage'
const applied = computed(() => {
  const value = route.query[searchKey]
  return typeof value === 'string' ? value.slice(0, 120) : ''
})
const page = computed(() => {
  const number = Number(route.query[pageKey])
  return Number.isSafeInteger(number) && number >= 1 && number <= 100000 ? number : 1
})
const search = ref(applied.value)
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, value => {
  clearTimeout(searchTimer)
  if (value.trim() !== applied.value) searchTimer = setTimeout(() => turn(1, value.trim()), 250)
})
const resultsRoot = useTemplateRef<HTMLElement>('resultsRoot')
let focusNextPage = false

function address(program: z.infer<typeof entry>, streamId?: string) {
  const query = new URLSearchParams({ agency: props.agencyId })
  if (program.imported) {
    query.set('group', program.id)
    if (streamId) query.set('stream', streamId)
  } else query.set('record', streamId ?? program.id)
  for (const key of ['catalogueSearch', 'cataloguePage', 'streamSearch', 'streamPage']) {
    const value = route.query[key]
    if (typeof value === 'string') query.set(key, value)
  }
  return localePath('/funding?' + query)
}

function facts(program: z.infer<typeof entry>): [string, string][] {
  return program.imported && program.id === '-' ? [] : [['ID', displayRecordId(program.imported ? 'program' : 'record', program.id)]]
}

async function load() {
  const request = ++requestNumber
  busy.value = true
  failure.value = undefined
  const query = new URLSearchParams({ q: applied.value, page: String(page.value) })
  if (props.group) query.set('group', props.group)
  try {
    const data = await adminRequest(agencyBusinessPath(props.agencyId) + '/funding-folders?' + query, folders)
    if (request !== requestNumber) return
    result.value = data
    if (props.group) emit('programTitle', data.programTitle)
  } catch (error) {
    if (request === requestNumber) failure.value = adminFailure(error)
    return
  } finally {
    if (request === requestNumber) busy.value = false
  }
  if (!focusNextPage) return
  focusNextPage = false
  await nextTick()
  resultsRoot.value?.querySelector<HTMLAnchorElement>('ul a')?.focus()
}
function turn(next: number, query = applied.value, focus = false) {
  clearTimeout(searchTimer)
  search.value = query
  focusNextPage = focus
  void router.replace({ query: { ...route.query, [searchKey]: query || undefined, [pageKey]: next > 1 ? String(next) : undefined } })
}
watch(applied, value => { search.value = value })
onMounted(() => watch([applied, page, () => props.revision], load, { immediate: true }))
onBeforeUnmount(() => { requestNumber += 1; clearTimeout(searchTimer) })
</script>

<template>
  <CatalogueBrowse v-model="search" :locale="locale" search-id="funding-folder-search" inline-search
    :search-label="group ? copy.searchStreams : copy.searchProgramsAndStreams" :count-label="countLabel"
    :filter-label="countLabel" :groups="[]" :result-count="busy || failure ? undefined : result?.items.length"
    @submit="turn(1, search.trim())" @clear="turn(1, '')">
    <div ref="resultsRoot">
      <p v-if="busy" role="status">{{ copy.loading }}</p>
      <template v-else-if="failure">
        <AdminRequestError :code="failure" />
        <gcds-button :lang="locale" button-role="secondary" @gcdsClick="load">{{ copy.retry }}</gcds-button>
      </template>
      <FundingResults v-else-if="result" catalogue :items="result.items"
        :item-key="item => JSON.stringify([item.id, item.imported])" :page="page"
        :more="result.hasMore" :label="copy.fundingPages" :empty="copy.noFundingMatches" @page="turn($event, applied, true)">
        <template #default="{ item }">
          <CatalogueResult v-if="!group" :to="item.id === '-' && item.imported ? undefined : address(item)" :facts="facts(item)"
            :title="item.title?.[locale] ?? copy.unassignedProgram">
            <template #fact-rows>
              <div class="stream-field">
                <dt>{{ copy.fundingStreams }}</dt>
                <dd>
                  <ul v-if="item.streams.length" class="stream-links">
                    <li v-for="stream in item.streams" :key="stream.id">
                      <NuxtLink :to="address(item, stream.id)">
                        {{ stream.title?.[locale] ?? copy.fundingStream + ' · ' + displayRecordId(item.imported ? 'stream' : 'record', stream.id) }}
                      </NuxtLink>
                    </li>
                  </ul>
                  <template v-else>{{ copy.noFundingStreams }}</template>
                </dd>
              </div>
            </template>
          </CatalogueResult>
          <CatalogueResult v-for="stream in group ? item.streams : []" :key="stream.id" :to="address(item, stream.id)"
            :title="stream.title?.[locale] ?? copy.fundingStream + ' · ' + displayRecordId('stream', stream.id)"
            :facts="[[copy.fundingProgram, item.title?.[locale] ?? copy.unassignedProgram], ['ID', displayRecordId('stream', stream.id)]]" />
        </template>
      </FundingResults>
    </div>
  </CatalogueBrowse>
</template>

<style scoped>
.stream-links { margin: 0; padding-inline-start: 1.25rem; }
.stream-links a { display: inline-flex; align-items: center; min-block-size: 44px; overflow-wrap: anywhere; }
</style>

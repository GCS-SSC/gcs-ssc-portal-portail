<script setup lang="ts">
import { z } from 'zod'
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { agencyBusinessPath, bilingualName } from '~/domain/production'
import { productionCopy } from '~/locales/production'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; group?: string; manual: boolean }>()
const { locale, localePath } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const folders = z.object({
  items: z.array(z.object({ id: z.string(), title: bilingualName.nullable() })),
  hasMore: z.boolean(),
})
const result = shallowRef<z.infer<typeof folders>>()
const { busy, failure, run } = useAdminAction()
const search = ref('')
const applied = ref('')
const page = ref(1)

function address(id: string) {
  const query = new URLSearchParams({ agency: props.agencyId, group: props.group ?? id })
  if (props.group) query.set('stream', id)
  return localePath('/funding?' + query)
}

async function load() {
  const query = new URLSearchParams({ q: applied.value, page: String(page.value) })
  if (props.group) query.set('group', props.group)
  const data = await run(() => adminRequest(agencyBusinessPath(props.agencyId) + '/funding-folders?' + query, folders))
  if (data) result.value = data
}
function submit() {
  applied.value = search.value.trim()
  page.value = 1
  void load()
}
function turn(next: number) {
  page.value = next
  void load()
}
onMounted(load)
</script>

<template>
  <section v-if="!manual || group || result?.items.length || applied || failure" aria-labelledby="funding-folder-heading">
    <h2 id="funding-folder-heading">{{ group ? copy.fundingStreams : manual ? copy.additionalFunding : copy.fundingPrograms }}</h2>
    <form class="production-actions folder-search" @submit.prevent="submit">
      <gcds-input input-id="funding-folder-search" name="funding-folder-search" :label="group ? copy.searchStreams : copy.searchPrograms"
        :lang="locale" :value="search" maxlength="120" validate-on="other" @gcdsInput="search = adminInput($event)" />
      <gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.search }}</gcds-button>
    </form>
    <p v-if="busy" role="status">{{ copy.loading }}</p>
    <template v-else-if="failure">
      <AdminRequestError :code="failure" />
      <gcds-button :lang="locale" button-role="secondary" @gcdsClick="load">{{ copy.retry }}</gcds-button>
    </template>
    <template v-else-if="result">
      <p v-if="!result.items.length" role="status">{{ copy.noFundingMatches }}</p>
      <ul v-else class="folder-results">
        <li v-for="item in result.items" :key="item.id">
          <NuxtLink :to="address(item.id)">
            {{ item.title?.[locale] ?? (group ? copy.fundingStream + ' · ' + displayRecordId('stream', item.id) : copy.unassignedProgram) }}
          </NuxtLink>
        </li>
      </ul>
      <nav v-if="page > 1 || result.hasMore" class="production-actions" :aria-label="copy.fundingPages">
        <gcds-button v-if="page > 1" :lang="locale" button-role="secondary" @gcdsClick="turn(page - 1)">{{ copy.previousPage }}</gcds-button>
        <span>{{ copy.pageNumber }} {{ page }}</span>
        <gcds-button v-if="result.hasMore" :lang="locale" button-role="secondary" @gcdsClick="turn(page + 1)">{{ copy.nextPage }}</gcds-button>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.folder-search { align-items: end; margin-block-end: var(--gcds-spacing-200); }
.folder-search gcds-input { --gcds-input-margin: 0; min-inline-size: 0; }
.folder-results { list-style: none; padding: 0; }
.folder-results li { border-block-start: 1px solid var(--gcds-border-default); }
.folder-results a { display: inline-flex; align-items: center; min-block-size: 44px; }
</style>

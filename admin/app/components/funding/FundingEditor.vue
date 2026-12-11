<script setup lang="ts">
import { canonicalPagePath } from '../../../../shared/page-locales'
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { CatalogueBrowse } from '#components'
import FundingResults from './FundingResults.vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { catalogueKinds, childKinds, parseFundingAmount } from '~/domain/agencyFunding'
import type { FundingKind, FundingRecord, SaveFunding } from '~/domain/agencyFunding'
import { productionCopy } from '~/locales/production'
import { fundingCopy } from '~/locales/funding'

const props = defineProps<{
  activeAgency?: { id: string; name: string; source: 'manual' | 'extension' }
  records: readonly Readonly<FundingRecord>[]
  editable: boolean
  loading: boolean
  save: (input: SaveFunding) => string | null | Promise<string | null>
}>()
const route = useRoute()
const { locale, localePath, t } = useLocale()
const copy = computed(() => fundingCopy[locale.value])
const production = computed(() => productionCopy[locale.value])
const resultLabel = computed(() => locale.value === 'fr' ? 'Résultats' : 'Results')
const source = computed(() => production.value.manual)
const recordId = computed(() => readRouteId('record', route.query.record))
const byId = computed(() => new Map(props.records.map(item => [item.id, item])))
const record = computed(() => typeof recordId.value === 'string' ? byId.value.get(recordId.value) : undefined)
const parent = computed(() => record.value?.parentId ? byId.value.get(record.value.parentId) : undefined)
const outcomes = computed(() => props.records.filter(item => item.kind === 'outcome'
  && item.parentId === (record.value?.kind === 'agreement' ? record.value.parentId : parent.value?.kind === 'agreement' ? parent.value.parentId : undefined)))
const childSearch = ref('')
const appliedChildSearch = ref('')
const streamPages = computed(() => [
  { section: 'agreements', kind: 'agreement', label: copy.value.sections.agreement },
  { section: 'opportunities', kind: 'opportunity', label: copy.value.sections.opportunity },
  { section: 'details', kind: 'details', label: production.value.streamDetails },
  { section: 'cost-categories', kind: 'streamCategory', label: production.value.streamCostCategories },
  { section: 'outcomes', kind: 'outcome', label: production.value.streamOutcomes },
] as const)
const selectedPage = computed(() => streamPages.value.find(item => item.section === route.query.section) ?? streamPages.value[0])
const streamSearch = computed(() => record.value?.kind === 'stream' && (selectedPage.value.kind === 'agreement' || selectedPage.value.kind === 'opportunity'))
const streamNavigation = computed(() => streamPages.value.map(item => ({
  label: item.label,
  current: item.section === selectedPage.value.section,
  to: { path: route.path, query: { ...route.query, section: item.section } },
})))
const sections = computed(() => {
  const page = selectedPage.value
  const kinds = record.value?.kind === 'stream' ? page.kind === 'details' ? [] : [page.kind]
    : record.value ? childKinds[record.value.kind] : ['program'] as const
  return kinds.map(kind => ({
    kind,
    title: record.value?.kind === 'stream' ? page.label : isCatalogueKind(kind) ? copy.value.sections[kind] : copy.value.kinds[kind],
    entries: props.records.filter(item => item.kind === kind && item.parentId === (record.value?.id ?? null)
      && (!isCatalogueKind(kind) || [item.title.en, item.title.fr, item.id, displayRecordId('record', item.id)]
        .some(value => value.toLowerCase().includes(appliedChildSearch.value.toLowerCase())))),
  }))
})
const childPageSize = 25
type ChildPages = Partial<Record<FundingKind, number>>
const childPages = ref<ChildPages>({})
const visitedLists = new Map<string, { search: string; pages: ChildPages }>()
function childPage(kind: FundingKind) { return childPages.value[kind] ?? 1 }
function childRange(kind: FundingKind, entries: readonly FundingRecord[]) {
  return entries.slice((childPage(kind) - 1) * childPageSize, childPage(kind) * childPageSize)
}
async function turnChildren(kind: FundingKind, next: number) {
  childPages.value[kind] = next
  await nextTick()
  document.getElementById('funding-' + kind)?.focus()
}
function updateChildSearch(value: string) {
  childSearch.value = value
  appliedChildSearch.value = childSearch.value.trim()
  childPages.value = {}
}
const money = computed(() => new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', {
  style: 'currency', currency: 'CAD',
}))

function isCatalogueKind(kind: FundingKind): kind is typeof catalogueKinds[number] {
  return catalogueKinds.some(item => item === kind)
}
function recordPath(id?: string, section?: string) {
  const query = new URLSearchParams()
  if (props.activeAgency) query.set('agency', props.activeAgency.id)
  if (id === undefined) query.set('view', 'catalogue')
  else query.set('record', id)
  if (section && section !== 'agreements') query.set('section', section)
  for (const key of ['catalogueSearch', 'cataloguePage']) {
    const value = route.query[key]
    if (typeof value === 'string') query.set(key, value)
  }
  return localePath(`/funding?${query}`)
}
const breadcrumbs = computed(() => {
  const items = []
  let child = record.value
  let ancestor = parent.value
  while (ancestor) {
    const section = ancestor.kind === 'stream' ? streamPages.value.find(page => page.kind === child?.kind)?.section : undefined
    items.unshift({ label: ancestor.title[locale.value], to: recordPath(ancestor.id, section) })
    child = ancestor
    ancestor = ancestor.parentId ? byId.value.get(ancestor.parentId) : undefined
  }
  return [{ label: copy.value.catalogue, to: recordPath() }, ...items]
})

const headerTrail = useFundingBreadcrumbs()
watchEffect(() => {
  if (recordId.value !== undefined && !props.loading) {
    headerTrail.value = { path: route.fullPath, stream: record.value?.kind === 'stream', items: breadcrumbs.value }
  }
})
onBeforeUnmount(() => { headerTrail.value = undefined })

type Draft = {
  agencyId: string
  kind: FundingKind
  id: string | null
  parentId: string | null
  title: { en: string, fr: string }
  description: { en: string; fr: string }
  outcomeId: string
  amount: string
}
const draft = ref<Draft | null>(null)
const checked = ref(false)
const failed = ref(false)
const saved = ref(false)
const pending = ref(false)
const editor = useTemplateRef<HTMLDialogElement>('editor')
const titleInput = useTemplateRef<HTMLElement>('titleInput')
const discard = useTemplateRef<HTMLDialogElement>('discard')
const article = useTemplateRef<HTMLElement>('article')
const dirty = ref(false)
let decideDiscard: ((accepted: boolean) => void) | undefined
const recordHeading = useTemplateRef<HTMLElement>('recordHeading')
let opener: HTMLElement | null = null
const invalidTitle = (language: 'en' | 'fr') => {
  const title = draft.value?.title[language].trim() ?? ''
  return checked.value && (title.length === 0 || title.length > 120)
}
const invalidAmount = computed(() =>
  checked.value && draft.value?.kind === 'lineItem' && parseFundingAmount(draft.value.amount) === null
)

async function openEditor(event: Event, kind: FundingKind, item?: Readonly<FundingRecord>) {
  const agency = props.activeAgency
  if (!agency || !props.editable) return
  opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  checked.value = false
  failed.value = false
  saved.value = false
  draft.value = {
    agencyId: agency.id,
    kind,
    id: item?.id ?? null,
    parentId: item ? item.parentId : record.value?.id ?? null,
    title: item ? { ...item.title } : { en: '', fr: '' },
    description: { en: item?.description?.en ?? '', fr: item?.description?.fr ?? '' },
    outcomeId: item?.outcomeId ?? '',
    amount: item?.amountCents == null ? '' : (item.amountCents / 100).toFixed(2),
  }
  await nextTick()
  editor.value?.showModal()
  titleInput.value?.shadowRoot?.querySelector("input")?.focus()
}

function closeEditor(restoreFocus = true) {
  if (pending.value) return
  editor.value?.close()
  draft.value = null
  setDirty(false)
  if (restoreFocus && opener?.isConnected) opener.focus()
  opener = null
}

function setDirty(value: boolean) {
  dirty.value = value
}

function confirmDiscard() {
  if (pending.value || decideDiscard) return false
  if (!dirty.value || !discard.value) return true
  discard.value.showModal()
  return new Promise<boolean>(resolve => { decideDiscard = resolve })
}
function finishDiscard(accepted: boolean) {
  discard.value?.close()
  decideDiscard?.(accepted)
  decideDiscard = undefined
}

function update(event: Event, key: 'en' | 'fr' | 'amount', field: 'title' | 'description' = 'title') {
  const target = event.target
  if (!draft.value || !target || !('value' in target) || typeof target.value !== 'string') return
  if (key === 'amount') draft.value.amount = target.value
  else draft.value[field][key] = target.value
  setDirty(true)
}

async function submit() {
  if (!draft.value || pending.value) return
  checked.value = true
  const missingDescription = draft.value.kind === 'program'
    ? (['en', 'fr'] as const).find(lang => !draft.value?.description[lang].trim())
    : undefined
  const firstInvalid = invalidTitle('en') ? 'funding-title-en'
    : invalidTitle('fr') ? 'funding-title-fr'
    : missingDescription ? 'funding-description-' + missingDescription
    : draft.value.kind === 'activity' && !draft.value.outcomeId ? 'funding-outcome'
    : invalidAmount.value ? 'funding-amount' : null
  if (firstInvalid) {
    await nextTick()
    document.getElementById(firstInvalid)?.focus()
    return
  }
  const { agencyId, kind, id, parentId, title, amount, description, outcomeId } = draft.value
  const editing = draft.value
  const result = props.save({
    agencyId, kind, id, parentId,
    fields: { title, description: kind === 'program' ? description : undefined, outcomeId: kind === 'activity' ? outcomeId : undefined, amountCents: kind === 'lineItem' ? parseFundingAmount(amount) : null },
  })
  let savedId: string | null
  if (typeof result === 'object' && result !== null) {
    pending.value = true
    try { savedId = await result } finally { pending.value = false }
    if (draft.value !== editing) return
  } else savedId = result
  if (!savedId) {
    failed.value = true
    return
  }
  closeEditor()
  saved.value = true
  if (kind === 'program' && id === null) await navigateTo(recordPath(savedId))
}

onBeforeRouteUpdate(async (to, from) => {
  if ((to.query.record === from.query.record && to.query.agency === from.query.agency && to.query.section === from.query.section) || !draft.value) return true
  if (!await confirmDiscard()) return false
  closeEditor(false)
  return true
})
onBeforeRouteLeave((to, from) => canonicalPagePath(to.path) === canonicalPagePath(from.path)
  && JSON.stringify(to.query) === JSON.stringify(from.query) ? true : confirmDiscard())
onBeforeUnmount(() => finishDiscard(false))
const listKey = computed(() => typeof recordId.value === 'string' ? JSON.stringify([recordId.value, selectedPage.value.section]) : undefined)
watch(listKey, (selected, previous) => {
  if (previous) visitedLists.set(previous, { search: appliedChildSearch.value, pages: { ...childPages.value } })
  const list = selected ? visitedLists.get(selected) : undefined
  childPages.value = list?.pages ?? {}
  childSearch.value = list?.search ?? ''
  appliedChildSearch.value = childSearch.value
  saved.value = false
})
const streamSectionBody = useTemplateRef<HTMLElement>('streamSectionBody')
watch(selectedPage, () => {
  if (record.value?.kind === 'stream') streamSectionBody.value?.querySelector('h2')?.focus()
}, { flush: 'post' })
watch(() => props.loading, async loading => {
  if (loading) return
  await nextTick()
  const focusTarget = recordHeading.value ?? article.value
  focusTarget?.focus()
})
</script>

<template>
  <article ref="article" class="funding" tabindex="-1">
    <p v-if="!activeAgency">{{ copy.root }}</p>
    <p v-else-if="loading" role="status">{{ production.loading }}</p>
    <template v-else>
      <p v-if="saved" role="status">{{ copy.savedProduction }}</p>
      <template v-if="recordId !== undefined && !record">
        <DemoPageHeading :title="copy.funding" />
        <p role="status">{{ copy.missing }}</p>
      </template>
      <template v-else>
        <div :class="{ 'stream-workspace': record?.kind === 'stream' }">
          <section v-if="record" class="record-heading" aria-labelledby="funding-record-title">
            <div id="funding-record-title" ref="recordHeading" tabindex="-1"><DemoPageHeading :title="record.title[locale]" /></div>
            <template v-if="record.kind !== 'stream'">
              <p v-if="record.description">{{ record.description[locale] }}</p>
              <p class="record-kind">{{ copy.kinds[record.kind] }}</p>
              <dl>
                <div><dt>{{ copy.source }}</dt><dd>{{ source }}</dd></div>
                <div><dt>{{ copy.recordId }}</dt><dd>{{ displayRecordId('record', record.id) }}</dd></div>
                <div v-if="record.outcomeId"><dt>{{ copy.outcome }}</dt><dd><NuxtLink :to="recordPath(record.outcomeId)">{{ byId.get(record.outcomeId)?.title[locale] }}</NuxtLink></dd></div>
                <div v-if="record.amountCents !== null"><dt>{{ copy.amount }}</dt><dd>{{ money.format(record.amountCents / 100) }}</dd></div>
              </dl>
              <div class="actions">
                <gcds-button v-if="editable" type="button" size="small" button-role="secondary" :lang="locale" @gcdsClick="openEditor($event, record.kind, record)">
                  {{ copy.edit }}
                </gcds-button>
              </div>
              <slot name="record" :record="record" :parent="parent" />
            </template>
          </section>
          <WorkspaceSectionNav v-if="record?.kind === 'stream'" class="stream-navigation" :label="production.streamNavigation" :items="streamNavigation" />
          <div ref="streamSectionBody" class="stream-section-body">
            <section v-if="record?.kind === 'stream' && selectedPage.kind === 'details'" aria-labelledby="stream-details-heading">
              <h2 id="stream-details-heading" tabindex="-1">{{ selectedPage.label }}</h2>
              <dl>
                <div v-if="parent"><dt>{{ production.fundingProgram }}</dt><dd>{{ parent.title[locale] }}</dd></div>
                <div><dt>ID</dt><dd>{{ displayRecordId('record', record.id) }}</dd></div>
                <div><dt>{{ copy.english }}</dt><dd lang="en">{{ record.title.en }}</dd></div>
                <div><dt>{{ copy.french }}</dt><dd lang="fr">{{ record.title.fr }}</dd></div>
                <div><dt>{{ copy.source }}</dt><dd>{{ source }}</dd></div>
              </dl>
              <p v-if="record.description">{{ record.description[locale] }}</p>
              <gcds-button v-if="editable" type="button" size="small" button-role="secondary" :lang="locale"
                @gcdsClick="openEditor($event, record.kind, record)">{{ copy.edit }}</gcds-button>
            </section>
            <component :is="streamSearch ? CatalogueBrowse : 'div'"
              v-bind="streamSearch ? {
                locale, searchId: 'funding-child-search', searchLabel: production.searchFunding, inlineSearch: true,
                countLabel: resultLabel, filterLabel: production.kind, groups: [],
                resultCount: sections[0]?.entries.length,
                modelValue: childSearch, 'onUpdate:modelValue': updateChildSearch, onClear: () => updateChildSearch(''),
              } : {}">
                <section v-for="section in sections" :key="section.kind" class="catalogue-section" :aria-labelledby="`funding-${section.kind}`">
                  <div class="section-heading">
                    <component :is="record && record.kind !== 'stream' ? 'h3' : 'h2'" :id="`funding-${section.kind}`" tabindex="-1">{{ record ? section.title : production.fundingPrograms }}</component>
                    <gcds-button v-if="editable && (section.kind !== 'activity' || outcomes.length) && (record || section.kind === 'program')" type="button" size="small" button-role="secondary" :lang="locale" @gcdsClick="openEditor($event, section.kind)">
                      {{ copy.add }} · {{ copy.kinds[section.kind] }}
                    </gcds-button>
                  </div>
                  <p v-if="section.kind === 'activity' && !outcomes.length">{{ copy.noOutcomes }}</p>
                  <slot v-else-if="!record" name="programs" />
                  <template v-else-if="section.kind === 'stream'">
                    <CatalogueBrowse :model-value="childSearch" :locale="locale" search-id="funding-stream-search"
                      :search-label="production.searchStreams" :count-label="resultLabel" :filter-label="production.browseStreams"
                      :groups="[]" :result-count="section.entries.length" @update:model-value="updateChildSearch" @clear="updateChildSearch('')">
                      <FundingResults catalogue :items="childRange(section.kind, section.entries)" :item-key="item => item.id"
                        :page="childPage(section.kind)" :more="section.entries.length > childPage(section.kind) * childPageSize"
                        :label="section.title" :empty="appliedChildSearch ? production.noFundingMatches : copy.empty"
                        @page="turnChildren(section.kind, $event)">
                        <template #default="{ item }"><CatalogueResult :to="recordPath(item.id)" :title="item.title[locale]" /></template>
                      </FundingResults>
                    </CatalogueBrowse>
                  </template>
                  <FundingResults v-else :catalogue="isCatalogueKind(section.kind)" :items="childRange(section.kind, section.entries)" :item-key="item => item.id"
                    :page="childPage(section.kind)" :more="section.entries.length > childPage(section.kind) * childPageSize"
                    :label="section.title" :empty="appliedChildSearch ? production.noFundingMatches : copy.empty"
                    @page="turnChildren(section.kind, $event)">
                    <template #default="{ item }">
                      <CatalogueResult v-if="isCatalogueKind(section.kind)" :to="recordPath(item.id)" :title="item.title[locale]"
                        :facts="record?.kind === 'stream' ? [['ID', displayRecordId('record', item.id)]] : undefined">
                        <slot v-if="record?.kind === 'stream'" name="stream-record-actions" :record="item" />
                      </CatalogueResult>
                      <template v-else>
                        <NuxtLink :to="recordPath(item.id)">{{ item.title[locale] }}</NuxtLink>
                        <span v-if="item.amountCents !== null" class="record-amount">{{ money.format(item.amountCents / 100) }}</span>
                      </template>
                    </template>
                  </FundingResults>
                </section>
            </component>
          </div>
        </div>
      </template>

      <dialog ref="editor" aria-labelledby="funding-editor-title" @cancel.prevent="closeEditor()">
        <form v-if="draft" novalidate :aria-busy="pending || undefined" @submit.prevent="submit">
          <h2 id="funding-editor-title">{{ draft.id ? copy.edit : copy.add }} · {{ copy.kinds[draft.kind] }}</h2>
          <p v-if="draft.parentId">{{ copy.parent }} · {{ byId.get(draft.parentId)?.title[locale] }}</p>
          <gcds-input ref="titleInput" autofocus id="funding-title-en" input-id="funding-title-en" name="funding-title-en" :label="copy.english" :value="draft.title.en" :lang="locale" :error-message="invalidTitle('en') ? copy.required : ''" maxlength="120" required :disabled="pending" validate-on="other" @gcdsInput="update($event, 'en')" />
          <gcds-input id="funding-title-fr" input-id="funding-title-fr" name="funding-title-fr" :label="copy.french" :value="draft.title.fr" :lang="locale" :error-message="invalidTitle('fr') ? copy.required : ''" maxlength="120" required :disabled="pending" validate-on="other" @gcdsInput="update($event, 'fr')" />
          <template v-if="draft.kind === 'program'">
            <gcds-textarea v-for="language in (['en', 'fr'] as const)" :key="language"
              :id="'funding-description-' + language" :textarea-id="'funding-description-' + language" :name="'funding-description-' + language"
              :label="copy.description[language]" :lang="locale" :value="draft.description[language]" required :maxlength="2000" :disabled="pending" validate-on="other"
              :error-message="checked && !draft.description[language].trim() ? copy.descriptionRequired : ''"
              @gcdsInput="update($event, language, 'description')" />
          </template>
          <gcds-select v-if="draft.kind === 'activity'" id="funding-outcome" select-id="funding-outcome" name="funding-outcome"
            :label="copy.outcome" :lang="locale" :value="draft.outcomeId" :default-value="copy.chooseOutcome" required :disabled="pending" validate-on="other"
            :error-message="checked && !draft.outcomeId ? copy.outcomeRequired : ''"
            @gcdsChange="draft.outcomeId = $event.detail; setDirty(true)">
            <option v-for="outcome in outcomes" :key="outcome.id" :value="outcome.id">{{ outcome.title[locale] }}</option>
          </gcds-select>
          <gcds-input v-if="draft.kind === 'lineItem'" id="funding-amount" input-id="funding-amount" name="funding-amount" :label="copy.amount" :hint="copy.amountHint" :value="draft.amount" :lang="locale" :error-message="invalidAmount ? copy.invalidAmount : ''" required :disabled="pending" validate-on="other" @gcdsInput="update($event, 'amount')" />
          <slot v-if="failed" name="save-error"><p role="alert">{{ copy.failed }}</p></slot>
          <div class="dialog-actions">
            <gcds-button type="submit" :lang="locale" :disabled="pending">{{ copy.saveProduction }}</gcds-button>
            <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="closeEditor()">{{ copy.cancel }}</gcds-button>
          </div>
        </form>
      </dialog>
      <dialog ref="discard" aria-labelledby="funding-discard-title" aria-describedby="funding-discard-description"
        @cancel.prevent="finishDiscard(false)">
        <h2 id="funding-discard-title">{{ t('discardTitle') }}</h2>
        <p id="funding-discard-description">{{ t('discardDescription') }}</p>
        <div class="dialog-actions">
          <gcds-button autofocus button-role="secondary" :lang="locale" @gcdsClick="finishDiscard(false)">{{ copy.cancel }}</gcds-button>
          <gcds-button button-role="danger" :lang="locale" @gcdsClick="finishDiscard(true)">{{ t('discardConfirm') }}</gcds-button>
        </div>
      </dialog>
    </template>
  </article>
</template>

<style scoped>
.funding { overflow-wrap: anywhere; }
.agency, .parent, .record-kind { margin-block: 0 .75rem; }
.stream-workspace { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gcds-spacing-300) 2.25rem; align-items: start; }
.record-heading, .stream-section-body { min-width: 0; }
.stream-workspace .catalogue-section { margin-top: 0; }
@media (width >= 48em) {
  .stream-workspace { grid-template-columns: minmax(11rem, 23.2%) minmax(0, 1fr); }
  .stream-workspace > .record-heading { grid-area: 1 / 2; }
  .stream-navigation { grid-area: 1 / 1 / span 2; }
  .stream-workspace > .stream-section-body { grid-area: 2 / 2; }
}
.actions, .section-heading { display: flex; align-items: center; flex-wrap: wrap; gap: .75rem 1.25rem; }
.section-heading { justify-content: space-between; margin-block-end: var(--gcds-spacing-200); }
.section-heading :is(h2, h3) { margin: 0; }
.catalogue-section { margin-top: 2rem; }
.record-amount { display: block; font: var(--gcds-font-text-small); }
dl { display: flex; flex-wrap: wrap; gap: .75rem 2rem; margin-block: 1rem; }
dt { font-weight: 700; }
dd { margin: 0; }
dialog gcds-input { display: block; margin-top: .75rem; }
</style>

<script setup lang="ts">
import type { WorkspaceTableState } from '../../../../shared/workspaceTable'
import { canonicalPagePath } from '../../../../shared/page-locales'
import { readRouteId, displayRecordId, routeRecordId } from 'portal-portail-record-ids'
import AgreementBudget from './AgreementBudget.vue'
import BudgetYearStatus from './BudgetYearStatus.vue'
import StreamCostCategories from './StreamCostCategories.vue'
import FundingResults from './FundingResults.vue'
import { catalogueKinds, hasFundingPage, isAgreementOutcome, parseFundingAmount } from '~/domain/agencyFunding'
import type { FundingKind, FundingRecord } from '~/domain/agencyFunding'
import { fiscalRange } from '~/domain/agencyFiscalYears'
import type { AgencyFiscalYear } from '~/domain/agencyFiscalYears'
import { fundingSave } from '~/domain/fundingSave'
import type { FundingSaveAttempt } from '~/domain/fundingSave'
import { budgetReturnQuery, budgetSetupState, budgetYearOptions } from '~/domain/budgetSetup'
import type { FiscalYearSource } from '~/composables/useAgencyFiscalYears'
import { productionCopy } from '~/locales/production'
import { fundingCopy } from '~/locales/funding'

const props = defineProps<{
  activeAgency?: { id: string; name: string }
  records: readonly Readonly<FundingRecord>[]
  yearSource: FiscalYearSource
  editable: boolean
  loading: boolean
  budgetedCategoryIds: readonly string[]
  deleteRecord: (id: string) => Promise<boolean>
  save: (attempt: FundingSaveAttempt) => Promise<string | null>
}>()
const route = useRoute()
const router = useRouter()
const { locale, localePath, t } = useLocale()
const copy = computed(() => fundingCopy[locale.value])
const production = computed(() => productionCopy[locale.value])
const resultLabel = computed(() => locale.value === 'fr' ? 'Résultats' : 'Results')
const source = computed(() => production.value.manual)
const recordId = computed(() => readRouteId('record', route.query.record))
const byId = computed(() => new Map(props.records.map(item => [item.id, item])))
const record = computed(() => typeof recordId.value === 'string' ? byId.value.get(recordId.value) : undefined)
const parent = computed(() => record.value?.parentId ? byId.value.get(record.value.parentId) : undefined)
const outcomes = computed(() => props.records.filter(item => isAgreementOutcome(record.value, item)))
const childSearch = ref('')
const appliedChildSearch = ref('')
const streamPages = computed(() => [
  { section: 'profile', kind: 'profile', label: production.value.streamProfile },
  { section: 'agreements', kind: 'agreement', label: copy.value.sections.agreement },
  { section: 'cost-categories', kind: 'streamCategory', label: production.value.streamCostCategories },
  { section: 'outcomes', kind: 'outcome', label: production.value.streamOutcomes },
] as const)
const agreementPages = computed(() => [
  { section: 'profile', kind: 'profile', label: production.value.streamProfile },
  { section: 'budget', kind: 'budget', label: copy.value.kinds.budget },
  { section: 'activities', kind: 'activity', label: production.value.agreementActivities },
  { section: 'forms', kind: 'forms', label: t('forms') },
] as const)
const recordWorkspace = computed(() => record.value?.kind === 'stream' || record.value?.kind === 'agreement')
function workspacePages(kind: FundingKind | undefined) {
  return kind === 'agreement' ? agreementPages.value : streamPages.value
}
function workspacePage(section: unknown) {
  const pages = workspacePages(record.value?.kind)
  return pages.find(item => item.section === section) ?? pages[0]
}
const selectedPage = computed(() => workspacePage(route.query.section))
const editableRows = computed(() => props.editable && (selectedPage.value.kind === 'outcome' || selectedPage.value.kind === 'activity'))
const streamRecordActions = computed(() => selectedPage.value.kind === 'agreement' || editableRows.value)
const workspaceNavigation = computed(() => workspacePages(record.value?.kind).map(item => ({
  label: item.label,
  current: item.section === selectedPage.value.section,
  to: { path: route.path, query: { ...route.query, section: item.section } },
})))
const sections = computed(() => {
  const page = selectedPage.value
  const kinds = recordWorkspace.value ? page.kind === 'profile' || page.kind === 'forms' || page.kind === 'budget' ? [] : [page.kind]
    : record.value ? record.value.kind === 'program' ? ['stream'] as const : [] : ['program'] as const
  return kinds.map(kind => ({
    kind,
    title: recordWorkspace.value ? page.label : isCatalogueKind(kind) ? copy.value.sections[kind] : copy.value.kinds[kind],
    entries: props.records.filter(item => item.kind === kind && item.parentId === (record.value?.id ?? null)
      && (recordWorkspace.value || !isCatalogueKind(kind) || [item.title.en, item.title.fr, item.id, displayRecordId('record', item.id)]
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
const budgets = computed(() => props.records.filter(item => item.kind === 'budget' && item.parentId === record.value?.id))
const fiscalBudgets = computed(() => budgets.value.flatMap(item => item.fiscalYear === undefined
  ? [] : [{ item, year: item.fiscalYear }]).sort((first, second) => first.year - second.year))
const unassignedBudgets = computed(() => budgets.value.filter(item => item.fiscalYear === undefined))
const budgetId = computed(() => readRouteId('record', route.query.budget))
const budgetTabs = computed(() => fiscalBudgets.value.map(({ item, year }) => ({
  id: item.id,
  label: `${year}–${year + 1}`,
  to: { query: { ...route.query, budget: routeRecordId('record', item.id) } },
})))
const yearOptions = computed(() => budgetYearOptions(props.yearSource.years, budgets.value))
const availableFiscalYears = computed(() => yearOptions.value?.available ?? [])
const budget = computed(() => (fiscalBudgets.value.find(({ item }) => item.id === budgetId.value) ?? fiscalBudgets.value[0])?.item)
const budgetHeading = useTemplateRef<HTMLElement>('budgetHeading')
async function retryYears() {
  await props.yearSource.load()
  await nextTick()
  budgetHeading.value?.focus()
}
function setupDestination(agencyId: string, agreementId: string, stream?: Readonly<FundingRecord>) {
  const agency = routeRecordId('agency', agencyId)
  return {
    path: stream ? route.path : localePath('/configuration/agency'),
    query: stream ? { agency, record: routeRecordId('record', stream.id), section: 'cost-categories' } : { agency },
    state: budgetSetupState({ agencyId, agreementId, budgetId: budget.value?.id, streamId: stream?.id }, route.query),
  }
}
const budgetReturn = computed(() => {
  if (!props.activeAgency || record.value?.kind !== 'stream' || selectedPage.value.kind !== 'streamCategory') return
  const query = budgetReturnQuery(router.options.history.state, { agencyId: props.activeAgency.id, streamId: record.value.id })
  if (!query) return
  const agreement = byId.value.get(readRouteId('record', query.record))
  if (agreement?.kind === 'agreement' && agreement.parentId === record.value.id) return { query }
})
const budgetLineParents = computed(() => props.records
  .filter(item => item.kind === 'streamCategory' && item.parentId === record.value?.parentId)
  .map(item => ({ id: item.id, label: item.title[locale.value] })))
const budgetLines = computed(() => {
  if (!budget.value) return []
  return props.records.flatMap(item => {
    if (item.kind !== 'lineItem' || !item.parentId) return []
    const parent = byId.value.get(item.parentId)
    const category = parent?.kind === 'subsection' && parent.parentId ? byId.value.get(parent.parentId) : parent
    if (category?.kind !== 'category' || category.parentId !== budget.value?.id) return []
    const line = parent?.kind === 'subsection'
      ? `${parent.title[locale.value]} / ${item.title[locale.value]}` : item.title[locale.value]
    const sourceCategory = category.streamCategoryId ? byId.value.get(category.streamCategoryId) : undefined
    return [{ id: item.id, category: (sourceCategory ?? category).title[locale.value], line, cents: item.amountCents ?? 0 }]
  })
})
function isCatalogueKind(kind: FundingKind): kind is typeof catalogueKinds[number] {
  return catalogueKinds.some(item => item === kind)
}
function recordPath(id?: string, section?: string) {
  const query = new URLSearchParams()
  if (props.activeAgency) query.set('agency', props.activeAgency.id)
  if (id === undefined) query.set('view', 'catalogue')
  else query.set('record', id)
  if (section && section !== 'profile') query.set('section', section)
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
    const section = ancestor.kind === 'stream' || ancestor.kind === 'agreement'
      ? workspacePages(ancestor.kind).find(page => page.kind === child?.kind)?.section : undefined
    items.unshift({ label: ancestor.title[locale.value], to: recordPath(ancestor.id, section) })
    child = ancestor
    ancestor = ancestor.parentId ? byId.value.get(ancestor.parentId) : undefined
  }
  return [{ label: copy.value.catalogue, to: recordPath() }, ...items]
})

const headerTrail = useFundingBreadcrumbs()
watchEffect(() => {
  if (recordId.value !== undefined && !props.loading) {
    headerTrail.value = { path: route.fullPath, workspace: recordWorkspace.value, items: breadcrumbs.value }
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
  fiscalYear?: AgencyFiscalYear
  amount: string
}
const draft = ref<Draft | null>(null)
const inlineBudget = ref(false)
const preserveDuringReload = computed(() => inlineBudget.value
  || (record.value?.kind === 'agreement' && selectedPage.value.kind === 'profile'))
const editorTitle = computed(() => {
  const item = draft.value
  if (!item) return ''
  if (item.kind === 'streamCategory') return item.id ? copy.value.editCategory : copy.value.addCategory
  if (item.kind === 'streamLineItem') return item.id ? copy.value.editStreamLine : copy.value.addStreamLine
  if (inlineBudget.value && !item.id) return copy.value.addLineItem
  return (item.id ? copy.value.edit : copy.value.add) + ' · ' + copy.value.kinds[item.kind]
})
const checked = ref(false)
const failed = ref(false)
const saved = ref(false)
const pending = ref(false)
type DeleteTarget = { id: string; title: string; kind: 'lineItem' | 'streamCategory' | 'streamLineItem' }
const deleteTarget = ref<DeleteTarget>()
const deleteTitle = computed(() => {
  if (deleteTarget.value?.kind === 'streamCategory') return copy.value.confirmDeleteCategory
  if (deleteTarget.value?.kind === 'streamLineItem') return copy.value.confirmDeleteStreamLine
  return copy.value.confirmDeleteLineItem
})
const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const deleteFailed = ref(false)
const deleted = ref<DeleteTarget['kind']>()
const costStatus = computed(() => {
  if (deleted.value === 'streamCategory') return copy.value.deletedCategory
  if (deleted.value === 'streamLineItem') return copy.value.deletedStreamLine
  return saved.value ? copy.value.costSaved : ''
})
watch(budgetId, () => { deleted.value = undefined })
const budgetEditor = useTemplateRef<HTMLElement>('budgetEditor')
const editor = useTemplateRef<HTMLDialogElement>('editor')
const titleInput = useTemplateRef<HTMLElement>('titleInput')
const discard = useTemplateRef<HTMLDialogElement>('discard')
const article = useTemplateRef<HTMLElement>('article')
const dirty = ref(false)
let pendingCreate: FundingSaveAttempt | undefined
let decideDiscard: ((accepted: boolean) => void) | undefined
const recordHeading = useTemplateRef<HTMLElement>('recordHeading')
let opener: HTMLElement | null = null
const invalidTitle = (language: 'en' | 'fr') => {
  const title = draft.value?.title[language].trim() ?? ''
  return checked.value && (title.length === 0 || title.length > 120)
}
const invalidOutcome = computed(() => checked.value && draft.value?.kind === 'activity'
  && !outcomes.value.some(item => item.id === draft.value?.outcomeId))
const invalidAmount = computed(() =>
  checked.value && draft.value?.kind === 'lineItem' && parseFundingAmount(draft.value.amount) === null
)

function recordDraft(agencyId: string, kind: FundingKind, item?: Readonly<FundingRecord>): Draft {
  return {
    agencyId,
    kind,
    id: item?.id ?? null,
    parentId: item ? item.parentId : record.value?.id ?? null,
    title: item ? { ...item.title } : { en: '', fr: '' },
    description: { en: item?.description?.en ?? '', fr: item?.description?.fr ?? '' },
    outcomeId: item?.outcomeId ?? '',
    amount: item?.amountCents == null ? '' : (item.amountCents / 100).toFixed(2),
  }
}

const editingProfile = computed(() => props.editable && record.value?.kind === 'stream' && selectedPage.value.kind === 'profile')
const profileIdentity = computed(() => editingProfile.value
  ? JSON.stringify([props.activeAgency?.id, record.value?.id]) : undefined)
watch(profileIdentity, (identity, previous) => {
  const agency = props.activeAgency
  const stream = record.value
  if (identity && agency && stream) {
    checked.value = false
    failed.value = false
    draft.value = recordDraft(agency.id, 'stream', stream)
  } else if (previous) closeEditor(false)
}, { immediate: true })

async function openEditor(event: Event, kind: FundingKind, options: {
  item?: Readonly<FundingRecord>
  inline?: boolean
  parentId?: string
} = {}) {
  const { item, inline = false, parentId } = options
  const agency = props.activeAgency
  if (!agency || !props.editable || pending.value) return
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  if (inlineBudget.value && !await confirmDiscard()) return
  if (inline && budget.value && budgetId.value !== budget.value.id) {
    const selected = budget.value.id
    await navigateTo({ query: { ...route.query, budget: routeRecordId('record', selected) } }, { replace: true })
    if (!trigger?.isConnected || budgetId.value !== selected || !props.editable) return
  }
  opener = trigger
  inlineBudget.value = inline
  setDirty(false)
  checked.value = false
  failed.value = false
  saved.value = false
  draft.value = recordDraft(agency.id, kind, item)
  if (parentId) draft.value.parentId = parentId
  if (inline && !item) draft.value.parentId = budgetLineParents.value.length === 1 ? budgetLineParents.value[0]?.id ?? null : null
  await nextTick()
  if (!inline) editor.value?.showModal()
  if (inline && !item && !draft.value?.parentId) document.getElementById('budget-line-parent')?.shadowRoot?.querySelector('select')?.focus()
  else titleInput.value?.shadowRoot?.querySelector('input')?.focus()
}

function editBudgetLine(event: Event, id: string) {
  const item = byId.value.get(id)
  if (item?.kind === 'lineItem') return openEditor(event, item.kind, { item, inline: true })
}

function editCost(event: Event, item: FundingRecord) {
  return openEditor(event, item.kind, { item })
}

function addStreamLine(event: Event, parentId: string) {
  return openEditor(event, 'streamLineItem', { parentId })
}

function confirmDeleteLine(event: Event, id: string) {
  const line = budgetLines.value.find(item => item.id === id)
  if (line) confirmDelete(event, { id, title: line.line, kind: 'lineItem' })
}

function confirmDeleteCost(event: Event, item: FundingRecord) {
  if (item.kind !== 'streamCategory' && item.kind !== 'streamLineItem') return
  confirmDelete(event, { id: item.id, title: item.title[locale.value], kind: item.kind })
}

function confirmDelete(event: Event, target: DeleteTarget) {
  if (!props.editable || pending.value || draft.value) return
  opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  deleteTarget.value = target
  deleteFailed.value = false
  deleted.value = undefined
  deleteDialog.value?.showModal()
}

function cancelDelete() {
  if (pending.value) return
  deleteDialog.value?.close()
  deleteTarget.value = undefined
  const trigger = opener?.shadowRoot?.querySelector('button') ?? opener
  trigger?.focus()
  opener = null
}

async function removeRecord() {
  const target = deleteTarget.value
  if (!target || !props.editable || pending.value) return
  pending.value = true
  const result = await props.deleteRecord(target.id).finally(() => { pending.value = false })
  if (!result) {
    deleteFailed.value = true
    return
  }
  cancelDelete()
  saved.value = false
  deleted.value = target.kind
  await nextTick()
  document.getElementById(target.kind === 'lineItem' ? 'agreement-budget-heading' : 'funding-streamCategory')?.focus()
}

async function cancelEditor() {
  if (editableRows.value && draft.value?.id && !await confirmDiscard()) return
  closeEditor()
}

async function restoreRowFocus(trigger: HTMLElement, kind: FundingKind, page: number) {
  const rendered = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  await rendered()
  const table = trigger.closest('gcds-table')
  if (!table?.isConnected || draft.value) return
  if (page > 1) {
    table.paginationCurrentPage = page
    if (!(await table.getVisibleRows()).length) table.paginationCurrentPage = page - 1
    await rendered()
  }
  if (!trigger.isConnected || draft.value) return
  if (trigger.getClientRects().length) trigger.shadowRoot?.querySelector('button')?.focus()
  else document.getElementById('funding-' + kind)?.focus()
}

function closeEditor(restoreFocus = true) {
  if (pending.value) return
  editor.value?.close()
  const fallback = inlineBudget.value ? budgetHeading.value : null
  draft.value = null
  inlineBudget.value = false
  setDirty(false)
  if (restoreFocus) (opener?.isConnected ? opener.shadowRoot?.querySelector('button') ?? opener : fallback)?.focus()
  opener = null
}

function setDirty(value: boolean) {
  pendingCreate = undefined
  dirty.value = value
}

function chooseFiscalYear(event: Event) {
  if (!draft.value || pending.value) return
  const selected = Number(adminInput(event))
  draft.value.fiscalYear = availableFiscalYears.value.find(year => year.year === selected)
  setDirty(true)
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
  if (editingProfile.value) saved.value = false
  setDirty(true)
}

async function submit() {
  if (!draft.value || pending.value) return
  failed.value = false
  checked.value = true
  const missingDescription = draft.value.kind === 'program'
    ? (['en', 'fr'] as const).find(lang => !draft.value?.description[lang].trim())
    : undefined
  const invalidYear = draft.value.kind === 'budget' && draft.value.fiscalYear === undefined
  const choosingBudgetParent = inlineBudget.value && draft.value.id === null
  const invalidParent = choosingBudgetParent && !budgetLineParents.value.some(item => item.id === draft.value?.parentId)
  const firstInvalid = invalidParent ? 'budget-line-parent' : invalidTitle('en') ? 'funding-title-en'
    : invalidTitle('fr') ? 'funding-title-fr'
    : missingDescription ? 'funding-description-' + missingDescription
    : invalidOutcome.value ? 'funding-outcome'
    : invalidYear ? 'funding-fiscal-year' : invalidAmount.value ? 'funding-amount' : null
  if (firstInvalid) {
    await nextTick()
    const field = document.getElementById(firstInvalid)
    const control = field?.shadowRoot?.querySelector<HTMLElement>('input, select') ?? field
    control?.focus()
    return
  }
  const { agencyId, kind, id, parentId, title, amount, description, outcomeId, fiscalYear } = draft.value
  const editing = draft.value
  const rowPage = opener?.closest('gcds-table')?.paginationCurrentPage
  const attempt = pendingCreate ?? fundingSave({
    agencyId, kind, id, parentId, fiscalYear,
    budgetCategory: choosingBudgetParent && budget.value && parentId ? { budgetId: budget.value.id, streamCategoryId: parentId } : undefined,
    fields: { title, description: kind === 'program' ? description : undefined, outcomeId: kind === 'activity' ? outcomeId : undefined, amountCents: kind === 'lineItem' ? parseFundingAmount(amount) : null },
  })
  if (id === null) pendingCreate = attempt
  pending.value = true
  let savedId: string | null
  try { savedId = await props.save(attempt) } finally { pending.value = false }
  if (draft.value !== editing) return
  if (!savedId) {
    failed.value = true
    return
  }
  if (editingProfile.value && record.value) {
    draft.value = recordDraft(agencyId, 'stream', record.value)
    checked.value = false
    setDirty(false)
  } else if (id && editableRows.value && opener) {
    const trigger = opener
    closeEditor(false)
    void restoreRowFocus(trigger, kind, rowPage ?? 1)
  } else closeEditor()
  deleted.value = undefined
  saved.value = true
  if (kind === 'budget' && selectedPage.value.kind === 'budget') {
    await navigateTo({ query: { ...route.query, budget: routeRecordId('record', savedId) } }, { replace: true })
  }
  if (kind === 'program' && id === null) await navigateTo(recordPath(savedId))
}

const unregister = router.beforeEach(async (to, from) => {
  if (canonicalPagePath(to.path) !== canonicalPagePath(from.path))
    return pending.value && deleteTarget.value ? false : confirmDiscard()
  if (JSON.stringify(to.query) === JSON.stringify(from.query)) return true
  if (deleteTarget.value) {
    if (pending.value) return false
    cancelDelete()
  }
  if ((fundingPage(to.query) === fundingPage(from.query)
    && to.query.record === from.query.record && to.query.agency === from.query.agency
    && (!inlineBudget.value || to.query.budget === from.query.budget)
    && workspacePage(to.query.section).section === workspacePage(from.query.section).section) || !draft.value) return true
  if (!await confirmDiscard()) return false
  closeEditor(false)
  return true
})
onBeforeUnmount(() => {
  unregister()
  finishDiscard(false)
})
const listKey = computed(() => typeof recordId.value === 'string' ? JSON.stringify([recordId.value, selectedPage.value.section]) : undefined)
watch(listKey, (selected, previous) => {
  if (previous) visitedLists.set(previous, { search: appliedChildSearch.value, pages: { ...childPages.value } })
  const list = selected ? visitedLists.get(selected) : undefined
  childPages.value = list?.pages ?? {}
  childSearch.value = list?.search ?? ''
  appliedChildSearch.value = childSearch.value
  saved.value = false
  deleted.value = undefined
})
const tableStates = new Map<string, WorkspaceTableState>()
const tableState = computed(() => !props.loading && listKey.value ? tableStates.get(listKey.value) : undefined)
function rememberTable(state: WorkspaceTableState) {
  if (listKey.value) tableStates.set(listKey.value, state)
}
const streamColumns = computed(() => [
  { field: 'id', header: 'ID', rowHeader: true },
  { field: 'name', header: production.value.streamRecordName, slotted: true },
])
const streamRows = computed(() => {
  const order = new Intl.Collator(locale.value, { numeric: true })
  return sections.value[0]?.entries.map(item => ({
    item, id: displayRecordId('record', item.id),
    name: item.title[locale.value] + ' ' + item.title[locale.value === 'en' ? 'fr' : 'en'],
  })).sort((left, right) => order.compare(left.name, right.name)) ?? []
})
const streamSectionBody = useTemplateRef<HTMLElement>('streamSectionBody')
watch(selectedPage, () => {
  if (recordWorkspace.value) streamSectionBody.value?.querySelector('h2')?.focus()
}, { flush: 'post' })
watch(() => props.records, () => {
  if (pending.value) return
  failed.value = false
  if (pendingCreate?.recordId && byId.value.has(pendingCreate.recordId)) closeEditor(false)
  pendingCreate = undefined
})
onMounted(() => budgetHeading.value?.focus())
watch(() => props.loading, async loading => {
  if (loading) {
    const state = listKey.value && tableStates.get(listKey.value)
    const table = streamSectionBody.value?.querySelector('gcds-table')
    if (state && table?.filter) rememberTable({ ...state, filterValue: table.filterValue ?? '' })
    return
  }
  await nextTick()
  if (!recordHeading.value && document.activeElement?.id === 'main-content') return
  const focusTarget = budgetHeading.value ?? recordHeading.value ?? article.value?.querySelector<HTMLElement>('#funding-program')
  focusTarget?.focus()
})
</script>

<template>
  <article ref="article" class="funding" tabindex="-1">
    <p v-if="!activeAgency">{{ copy.root }}</p>
    <p v-else-if="loading" role="status">{{ production.loading }}</p>
    <template v-if="activeAgency && (!loading || preserveDuringReload)">
      <p v-if="saved && selectedPage.kind !== 'streamCategory'" role="status">{{ copy.savedProduction }}</p>
      <template v-if="recordId !== undefined && !record">
        <DemoPageHeading :title="copy.notFound" />
        <NuxtLink :to="recordPath()">{{ copy.catalogue }}</NuxtLink>
      </template>
      <template v-else>
        <div v-show="!loading" :class="{ 'stream-workspace': recordWorkspace }">
          <section v-if="record" class="record-heading" aria-labelledby="funding-record-title">
            <div id="funding-record-title" ref="recordHeading" tabindex="-1"><DemoPageHeading :title="record.title[locale]" /></div>
            <template v-if="record.kind === 'program'">
              <p v-if="record.description">{{ record.description[locale] }}</p>
              <p class="record-kind">{{ copy.kinds[record.kind] }}</p>
              <dl>
                <div><dt>{{ copy.source }}</dt><dd>{{ source }}</dd></div>
                <div><dt>{{ copy.recordId }}</dt><dd>{{ displayRecordId('record', record.id) }}</dd></div>
              </dl>
              <div class="actions">
                <gcds-button v-if="editable" type="button" size="small" button-role="secondary" :lang="locale" @gcdsClick="openEditor($event, record.kind, { item: record })">
                  {{ copy.edit }}
                </gcds-button>
              </div>
            </template>
          </section>
          <WorkspaceSectionNav v-if="recordWorkspace" class="stream-navigation"
            :label="record?.kind === 'agreement' ? production.agreementNavigation : production.streamNavigation" :items="workspaceNavigation" />
          <div ref="streamSectionBody" class="stream-section-body">
            <section v-if="record?.kind === 'stream' && selectedPage.kind === 'profile'" aria-labelledby="stream-profile-heading">
              <h2 id="stream-profile-heading" tabindex="-1">{{ selectedPage.label }}</h2>
              <dl>
                <div v-if="parent"><dt>{{ production.fundingProgram }}</dt><dd>{{ parent.title[locale] }}</dd></div>
                <div><dt>ID</dt><dd>{{ displayRecordId('record', record.id) }}</dd></div>
                <template v-if="!editable">
                  <div><dt>{{ copy.english }}</dt><dd lang="en">{{ record.title.en }}</dd></div>
                  <div><dt>{{ copy.french }}</dt><dd lang="fr">{{ record.title.fr }}</dd></div>
                </template>
                <div><dt>{{ copy.source }}</dt><dd>{{ source }}</dd></div>
              </dl>
              <p v-if="record.description">{{ record.description[locale] }}</p>
              <form v-if="editable && draft" class="stream-profile-form" novalidate :inert="pending" :aria-busy="pending || undefined" @submit.prevent="submit">
                <gcds-input v-for="language in (['en', 'fr'] as const)" :id="'funding-title-' + language" :key="language"
                  :input-id="'funding-title-' + language" :name="'funding-title-' + language"
                  :label="language === 'en' ? copy.english : copy.french" :value="draft.title[language]" :lang="locale"
                  :error-message="invalidTitle(language) ? copy.required : ''" maxlength="120" required :disabled="pending"
                  validate-on="other" @gcdsInput="update($event, language)" />
                <slot v-if="failed" name="save-error" :inline="inlineBudget"><p role="alert">{{ copy.failed }}</p></slot>
                <gcds-button type="submit" :lang="locale" :disabled="pending || !dirty">{{ copy.saveProduction }}</gcds-button>
              </form>
            </section>
            <section v-if="record?.kind === 'agreement' && selectedPage.kind === 'profile'" aria-labelledby="agreement-profile-heading">
              <div class="section-heading">
                <h2 id="agreement-profile-heading" tabindex="-1">{{ selectedPage.label }}</h2>
                <gcds-button v-if="editable" type="button" size="small" button-role="secondary" :lang="locale"
                  @gcdsClick="openEditor($event, record.kind, { item: record })">{{ copy.edit }}</gcds-button>
              </div>
              <slot name="agreement-profile" :record="record" :parent="parent" />
            </section>
            <section v-if="record?.kind === 'agreement' && selectedPage.kind === 'budget'" aria-labelledby="agreement-budget-heading">
              <div class="section-heading">
                <h2 id="agreement-budget-heading" ref="budgetHeading" tabindex="-1">{{ selectedPage.label }}</h2>
                <gcds-button v-if="editable" type="button" size="small" button-role="secondary" :lang="locale" :disabled="!availableFiscalYears.length"
                  @gcdsClick="openEditor($event, 'budget')">{{ copy.addBudget }}</gcds-button>
              </div>
              <BudgetYearStatus v-if="!yearOptions" :failure="yearSource.failure" @retry="retryYears" />
              <p v-else-if="editable && yearOptions.guidance">
                {{ copy[yearOptions.guidance] }}
                <NuxtLink :to="setupDestination(activeAgency.id, record.id)">{{ copy.setupAgencyYears }}</NuxtLink>
              </p>
              <p v-if="deleted" role="status">{{ copy.deletedLineItem }}</p>
              <FundingTabs v-if="budget" :label="copy.fiscalYears" :items="budgetTabs" :current="budget.id">
                <AgreementBudget :title="budget.title[locale]" :lines="budgetLines" :locale="locale"
                  :editable="editable || inlineBudget" :pending="pending" :actions-label="production.streamRecordActions"
                  :can-add-line="budgetLineParents.length > 0" :editing="inlineBudget" @remove="confirmDeleteLine" @edit="editBudgetLine" @add="openEditor($event, 'lineItem', { inline: true })">
                  <template v-if="parent?.kind === 'stream'" #category-setup>
                    <NuxtLink :to="setupDestination(activeAgency.id, record.id, parent)">{{ copy.manageStreamCategories }}</NuxtLink>
                  </template>
                  <div ref="budgetEditor" />
                </AgreementBudget>
              </FundingTabs>
              <p v-else-if="!budgets.length">{{ copy.noBudgets }}</p>
              <section v-if="unassignedBudgets.length">
                <h3>{{ copy.unassignedBudgets }}</h3>
                <ul>
                  <li v-for="item in unassignedBudgets" :key="item.id">
                    <gcds-button v-if="editable" type="button" button-role="secondary" size="small" :lang="locale" :disabled="!availableFiscalYears.length"
                      @gcdsClick="openEditor($event, 'budget', { item })">{{ item.title[locale] }}</gcds-button>
                    <span v-else>{{ item.title[locale] }}</span>
                  </li>
                </ul>
              </section>
            </section>
            <section v-if="record?.kind === 'agreement' && selectedPage.kind === 'forms'" aria-labelledby="agreement-forms-heading">
              <h2 id="agreement-forms-heading" tabindex="-1">{{ selectedPage.label }}</h2>
              <slot name="agreement-forms" :record="record" />
            </section>
            <section v-for="section in sections" :key="section.kind" class="catalogue-section" :aria-labelledby="`funding-${section.kind}`">
              <div class="section-heading">
                <component :is="record && !recordWorkspace ? 'h3' : 'h2'" :id="`funding-${section.kind}`" tabindex="-1">{{ record ? section.title : production.fundingPrograms }}</component>
                <span v-if="section.kind === 'streamCategory'" role="status" class="cost-status">{{ costStatus }}</span>
                <gcds-button v-if="editable && (section.kind !== 'activity' || outcomes.length) && (record || section.kind === 'program')" type="button" size="small" :button-role="section.kind === 'streamCategory' ? 'primary' : 'secondary'" :lang="locale" @gcdsClick="openEditor($event, section.kind)">
                  {{ section.kind === 'streamCategory' ? copy.addCategory : copy.add + ' · ' + copy.kinds[section.kind] }}
                </gcds-button>
              </div>
              <p v-if="section.kind === 'activity' && !outcomes.length">{{ copy.noOutcomes }}</p>
              <StreamCostCategories v-if="section.kind === 'streamCategory'" :categories="section.entries" :records="records"
                :budgeted-category-ids="budgetedCategoryIds" :editable="editable" :initial-state="tableState"
                @state-change="rememberTable" @edit="editCost" @add-line="addStreamLine" @remove="confirmDeleteCost" />
              <WorkspaceTable v-else-if="recordWorkspace" :key="section.kind" :locale="locale" :caption="section.title"
                :columns="streamColumns" :rows="streamRows" :row-key="row => row.item.id"
                :actions-label="streamRecordActions ? production.streamRecordActions : undefined"
                :initial-state="tableState" @state-change="rememberTable">
                <template #name="{ row }">
                  <NuxtLink :to="recordPath(row.item.id)" :external="!hasFundingPage(row.item.kind)">{{ row.item.title[locale] }}</NuxtLink>
                </template>
                <template #actions="{ row }">
                  <gcds-button v-if="editableRows" type="button" size="small" button-role="secondary" :lang="locale"
                    @gcdsClick="openEditor($event, row.item.kind, { item: row.item })">
                    {{ copy.edit }}<gcds-sr-only tag="span"> · {{ row.item.title[locale] }}</gcds-sr-only>
                  </gcds-button>
                  <slot v-else name="stream-record-actions" :record="row.item" />
                </template>
              </WorkspaceTable>
              <slot v-else-if="!record" name="programs" />
              <template v-else-if="section.kind === 'stream'">
                <CatalogueBrowse :model-value="childSearch" :locale="locale" search-id="funding-stream-search"
                  :search-label="production.searchStreams" :count-label="resultLabel" :filter-label="production.browseStreams"
                  :groups="[]" :result-count="section.entries.length" @update:model-value="updateChildSearch" @clear="updateChildSearch('')">
                  <FundingResults :items="childRange(section.kind, section.entries)" :item-key="item => item.id"
                    :page="childPage(section.kind)" :more="section.entries.length > childPage(section.kind) * childPageSize"
                    :label="section.title" :empty="appliedChildSearch ? production.noFundingMatches : copy.empty"
                    @page="turnChildren(section.kind, $event)">
                    <template #default="{ item }"><CatalogueResult :to="recordPath(item.id)" :title="item.title[locale]" /></template>
                  </FundingResults>
                </CatalogueBrowse>
              </template>
              <p v-if="editable && budgetReturn"><NuxtLink :to="budgetReturn">{{ copy.backToBudget }}</NuxtLink></p>
            </section>
          </div>
        </div>
      </template>

      <dialog ref="editor" aria-labelledby="funding-editor-title" @cancel.prevent="cancelEditor">
        <Teleport :to="budgetEditor ?? 'body'" :disabled="!inlineBudget">
          <form v-if="draft && !editingProfile" :class="{ 'budget-line-editor': inlineBudget }" novalidate :inert="pending" :aria-busy="pending || undefined" @submit.prevent="submit">
            <component :is="inlineBudget ? 'h4' : 'h2'" id="funding-editor-title">{{ editorTitle }}</component>
            <gcds-select v-if="inlineBudget && draft.id === null" id="budget-line-parent" select-id="budget-line-parent" name="parentId"
              :label="copy.kinds.category" :value="draft.parentId ?? ''" :lang="locale"
              :disabled="pending" required validate-on="other" :error-message="checked && !draft.parentId ? copy.chooseBudgetCategory : ''"
              @gcdsChange="draft.parentId = adminInput($event) || null; setDirty(true)">
              <option value="">{{ copy.chooseBudgetCategory }}</option>
              <option v-for="item in budgetLineParents" :key="item.id" :value="item.id">{{ item.label }}</option>
            </gcds-select>
            <p v-else-if="draft.parentId">{{ draft.kind === 'streamLineItem' ? copy.kinds.category : draft.kind === 'streamCategory' ? copy.kinds.stream : copy.parent }} · {{ byId.get(draft.parentId)?.title[locale] }}</p>
            <gcds-input ref="titleInput" autofocus id="funding-title-en" input-id="funding-title-en" name="funding-title-en" :label="copy.english" :value="draft.title.en" :lang="locale" :error-message="invalidTitle('en') ? copy.required : ''" maxlength="120" required :disabled="pending" validate-on="other" @gcdsInput="update($event, 'en')" />
            <gcds-input id="funding-title-fr" input-id="funding-title-fr" name="funding-title-fr" :label="copy.french" :value="draft.title.fr" :lang="locale" :error-message="invalidTitle('fr') ? copy.required : ''" maxlength="120" required :disabled="pending" validate-on="other" @gcdsInput="update($event, 'fr')" />
            <template v-if="draft.kind === 'program'">
              <gcds-textarea v-for="language in (['en', 'fr'] as const)" :key="language"
                :id="'funding-description-' + language" :textarea-id="'funding-description-' + language" :name="'funding-description-' + language"
                :label="copy.description[language]" :lang="locale" :value="draft.description[language]" required :maxlength="2000" :disabled="pending" validate-on="other"
                :error-message="checked && !draft.description[language].trim() ? copy.descriptionRequired : ''"
                @gcdsInput="update($event, language, 'description')" />
            </template>
            <gcds-select v-if="draft.kind === 'budget'"
              id="funding-fiscal-year" select-id="funding-fiscal-year" name="fiscalYear"
              :label="copy.fiscalYear" :lang="locale" :value="draft.fiscalYear?.year.toString() ?? ''" required :disabled="pending"
              validate-on="other" :error-message="checked && draft.fiscalYear === undefined ? copy.fiscalYearRequired : ''"
              @gcdsChange="chooseFiscalYear">
              <option value="">{{ copy.fiscalYearRequired }}</option>
              <option v-for="year in availableFiscalYears" :key="year.year" :value="String(year.year)">{{ year.label }} · {{ fiscalRange(year.periodStart, locale) }}</option>
            </gcds-select>
            <gcds-select v-if="draft.kind === 'activity'" id="funding-outcome" select-id="funding-outcome" name="funding-outcome"
              :label="copy.outcome" :lang="locale" :value="draft.outcomeId" :default-value="copy.chooseOutcome" required :disabled="pending" validate-on="other"
              :error-message="invalidOutcome ? copy.outcomeRequired : ''"
              @gcdsChange="draft.outcomeId = adminInput($event); setDirty(true)">
              <option v-for="outcome in outcomes" :key="outcome.id" :value="outcome.id">{{ outcome.title[locale] }}</option>
            </gcds-select>
            <gcds-input v-if="draft.kind === 'lineItem'" id="funding-amount" input-id="funding-amount" name="funding-amount" :label="copy.amount" :hint="copy.amountHint" :value="draft.amount" :lang="locale" :error-message="invalidAmount ? copy.invalidAmount : ''" required :disabled="pending" validate-on="other" @gcdsInput="update($event, 'amount')" />
            <slot v-if="failed" name="save-error" :inline="inlineBudget"><p role="alert">{{ copy.failed }}</p></slot>
            <div class="dialog-actions">
              <gcds-button type="submit" :lang="locale" :disabled="pending">{{ copy.saveProduction }}</gcds-button>
              <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="cancelEditor">{{ copy.cancel }}</gcds-button>
            </div>
          </form>
        </Teleport>
      </dialog>
      <dialog ref="deleteDialog" aria-labelledby="funding-delete-title" @cancel.prevent="cancelDelete">
        <h2 id="funding-delete-title">{{ deleteTitle }}</h2>
        <p>{{ deleteTarget?.title }}</p>
        <slot v-if="deleteFailed" name="save-error" :inline="inlineBudget"><p role="alert">{{ copy.failed }}</p></slot>
        <div class="dialog-actions">
          <gcds-button autofocus type="button" button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="cancelDelete">{{ copy.cancel }}</gcds-button>
          <gcds-button type="button" button-role="danger" :lang="locale" :disabled="pending" @gcdsClick="removeRecord">{{ copy.deleteLineItem }}</gcds-button>
        </div>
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
.budget-line-editor { margin-block: 1rem; }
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
.cost-status { margin-inline-start: auto; font: var(--gcds-font-text-small); color: var(--gcds-color-green-750); }
.cost-status:empty { display: none; }
.catalogue-section { margin-top: 2rem; }
dl { display: flex; flex-wrap: wrap; gap: .75rem 2rem; margin-block: 1rem; }
dt { font-weight: 700; }
dd { margin: 0; }
dialog gcds-input { display: block; margin-top: .75rem; }
.stream-profile-form gcds-input { display: block; }
</style>

<script setup lang="ts">
import { displayRecordId, readRouteId } from 'portal-portail-record-ids'
import { auditRecordReferences } from '~/domain/audit-record-references'
import { z } from 'zod'
import { auditFilters, auditTransactionOutcomes, validAuditDates } from '../../../shared/audit-filters'
import AdminRequestError from './AdminRequestError.vue'

const entry = z.object({
  id: z.string(), occurred_at: z.string(), relation: z.string(), operation: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  actor_id: z.string().nullable(), database_actor: z.string(), request_id: z.string().nullable(),
  before_key: z.record(z.string(), z.unknown()).nullable(), after_key: z.record(z.string(), z.unknown()).nullable(),
  before_values: z.record(z.string(), z.unknown()).nullable(), after_values: z.record(z.string(), z.unknown()).nullable(),
})
const accessEntry = z.object({
  id: z.string(), occurred_at: z.string(), target: z.enum(['admin', 'portal']), operation: z.string(),
  actor_id: z.string().nullable(), request_id: z.string().nullable(), duration_ms: z.number(),
  outcome: z.enum(['success', 'failed']), transaction_outcome: z.enum(['committed', 'rolled_back', 'unknown']),
  row_count: z.number().nullable(),
})
const page = z.object({ items: z.array(z.union([entry, accessEntry])), next: z.string().nullable() })
type Entry = z.infer<typeof entry> | z.infer<typeof accessEntry>
const props = defineProps<{ kind: 'change' | 'access' }>()
const title = computed(() => props.kind === 'change' ? t('audit') : t('accessLog'))

const { locale, localePath, t } = useLocale()
const copy = computed(() => locale.value === 'fr' ? {
  search: 'Rechercher dans le journal', submitSearch: 'Rechercher', clearSearch: 'Effacer la recherche',
  from: 'Du (UTC)', to: 'Au (UTC)', dateHint: 'AAAA-MM-JJ', invalidFilters: 'Vérifiez les dates, les identifiants et la longueur des champs.',
  source: props.kind === 'change' ? 'Base de données' : 'Application', admin: 'Administration', portal: 'Portail', operation: 'Opération', all: 'Toutes',
  time: 'Date et heure', relation: 'Table', actor: 'Acteur', request: 'Identifiant de la requête',
  details: 'Détails', close: 'Fermer', before: 'Avant', after: 'Après', next: 'Suivant', previous: 'Précédent',
  empty: 'Aucune modification ne correspond aux filtres.', loading: 'Chargement du journal…',
  retry: 'Réessayer', filters: 'Filtres', cancel: 'Annuler', filter: 'Appliquer les filtres', clear: 'Effacer les filtres',
  target: 'Base de données cible', outcome: 'Résultat', success: 'Réussite', failed: 'Échec',
  transaction: 'Transaction', committed: 'Validée', rolled_back: 'Annulée', unknown: 'Inconnue',
  duration: 'Durée', count: 'Nombre de lignes', emptyAccess: 'Aucune requête ne correspond aux filtres.',
  INSERT: 'Création', UPDATE: 'Modification', DELETE: 'Suppression',
} : {
  search: 'Search this log', submitSearch: 'Search', clearSearch: 'Clear search',
  from: 'From (UTC)', to: 'To (UTC)', dateHint: 'YYYY-MM-DD', invalidFilters: 'Check dates, identifiers and field lengths.',
  source: props.kind === 'change' ? 'Database' : 'Application', admin: 'Administration', portal: 'Portal', operation: 'Operation', all: 'All',
  time: 'Date and time', relation: 'Table', actor: 'Actor', request: 'Request ID',
  details: 'Details', close: 'Close', before: 'Before', after: 'After', next: 'Next', previous: 'Previous',
  empty: 'No changes match the filters.', loading: 'Loading audit history…',
  retry: 'Try again', filters: 'Filters', cancel: 'Cancel', filter: 'Apply filters', clear: 'Clear filters',
  target: 'Target database', outcome: 'Outcome', success: 'Success', failed: 'Failed',
  transaction: 'Transaction', committed: 'Committed', rolled_back: 'Rolled back', unknown: 'Unknown',
  duration: 'Duration', count: 'Row count', emptyAccess: 'No queries match the filters.',
  INSERT: 'Create', UPDATE: 'Update', DELETE: 'Delete',
})
const defaults = { source: 'admin', operation: '', requestId: '', actor: '', from: '', to: '', relation: '', target: '', transaction: '' }
const draft = ref({ ...defaults })
const applied = ref({ ...defaults })
const search = ref('')
const queryText = ref('')
const invalidFilters = ref(false)
const cursors = ref<string[]>([])
const result = shallowRef<z.infer<typeof page>>()
const failure = ref<ReturnType<typeof adminFailure>>()
const loading = ref(false)
const selected = shallowRef<Entry>()
const filterDialog = useTemplateRef<HTMLDialogElement>('filterDialog')
const filterSession = ref(0)
const filterButton = useTemplateRef<HTMLElement>('filterButton')
const filterCount = computed(() => Object.values(applied.value).filter((value, index) => value !== Object.values(defaults)[index]).length)
const textFields = computed(() => [
  { key: 'actor', label: copy.value.actor, max: 128 },
  { key: 'requestId', label: copy.value.request, max: 36 },
  ...(props.kind === 'change' ? [{ key: 'relation' as const, label: copy.value.relation, max: 128 }] : []),
  { key: 'from', label: copy.value.from, max: 10, hint: copy.value.dateHint },
  { key: 'to', label: copy.value.to, max: 10, hint: copy.value.dateHint },
] satisfies { key: keyof typeof defaults; label: string; max: number; hint?: string }[])

const filterSummary = computed(() => {
  const { source, operation, actor, requestId, from, to, relation, target, transaction } = applied.value
  const labels = copy.value
  const operationLabel = props.kind === 'change' ? labels.operation : labels.outcome
  const operationText = Object.entries(labels).find(([key]) => key === operation)?.[1] ?? operation
  const transactionText = Object.entries(labels).find(([key]) => key === transaction)?.[1] ?? transaction
  return [
    source === 'portal' && [labels.source, labels.portal],
    operation && [operationLabel, operationText],
    actor && [labels.actor, actor],
    requestId && [labels.request, requestId],
    from && [labels.from, from],
    to && [labels.to, to],
    relation && [labels.relation, relation],
    target && [labels.target, target === 'portal' ? labels.portal : labels.admin],
    transaction && [labels.transaction, transactionText],
  ].filter(item => Array.isArray(item))
})

function openFilters() {
  filterSession.value++
  draft.value = { ...applied.value }
  invalidFilters.value = false
  filterDialog.value?.showModal()
}

function handleEnter(event: KeyboardEvent) {
  if (event.isComposing) event.stopPropagation()
  else event.preventDefault()
}

const detailDialog = useTemplateRef<HTMLDialogElement>('detailDialog')
let trigger: HTMLElement | undefined
let requestNumber = 0

const columns = computed(() => [
  { field: 'time', header: copy.value.time, rowHeader: true },
  { field: 'relation', header: props.kind === 'change' ? copy.value.relation : copy.value.target },
  { field: 'operation', header: copy.value.operation },
  ...(props.kind === 'access' ? [{ field: 'outcome', header: copy.value.outcome }] : []),
])
const rows = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' })
  return result.value?.items.map(item => ({
    time: format.format(new Date(item.occurred_at)), relation: 'relation' in item ? item.relation : copy.value[item.target],
    operation: 'relation' in item ? copy.value[item.operation] : item.operation,
    outcome: 'outcome' in item ? copy.value[item.outcome] : '', item,
  })) ?? []
})

async function load() {
  const request = ++requestNumber
  loading.value = true
  result.value = undefined
  failure.value = undefined
  const query = new URLSearchParams({ source: applied.value.source })
  if (applied.value.operation) query.set(props.kind === 'change' ? 'operation' : 'outcome', applied.value.operation)
  for (const key of ['requestId', 'actor', 'from', 'to', 'relation', 'target', 'transaction'] as const) {
    if (applied.value[key]) query.set(key, key === 'actor' ? readRouteId('person', applied.value[key]) : applied.value[key])
  }
  if (queryText.value) query.set('q', queryText.value)
  const cursor = cursors.value.at(-1)
  if (cursor) query.set('before', cursor)
  try {
    const endpoint = props.kind === 'change' ? '/v1/audit' : '/v1/audit/access'
    const response = await adminRequest(endpoint + '?' + query, page)
    if (request === requestNumber) result.value = response
  } catch (error) {
    if (request === requestNumber) failure.value = adminFailure(error)
  } finally {
    if (request === requestNumber) loading.value = false
  }
}

function refreshResults() {
  cursors.value = []
  void load()
}

function apply() {
  const { source, actor, requestId, from, to } = draft.value
  const parsed = auditFilters.safeParse({
    source, actor: actor.trim() ? readRouteId('person', actor.trim()) : undefined, requestId: requestId.trim() || undefined,
    from: from.trim() || undefined, to: to.trim() || undefined,
  })
  if ((actor.trim() && !readRouteId('person', actor.trim())) || !parsed.success || !validAuditDates(parsed.data)) {
    invalidFilters.value = true
    return
  }
  applied.value = { ...draft.value, actor: actor.trim(), requestId: requestId.trim(),
    from: from.trim(), to: to.trim(), relation: draft.value.relation.trim() }
  filterDialog.value?.close()
  refreshResults()
}

function clear() {
  draft.value = { ...defaults }
  apply()
}

function runSearch() {
  queryText.value = search.value.trim()
  refreshResults()
}

function clearSearch() {
  search.value = ''
  runSearch()
}

async function open(item: Entry, event: Event) {
  trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  selected.value = item
  await nextTick()
  detailDialog.value?.showModal()
}

function closed() {
  if (detailDialog.value?.open) return
  selected.value = undefined
  if (document.activeElement === document.body) trigger?.focus()
  trigger = undefined
}

onMounted(load)
onBeforeUnmount(() => { requestNumber += 1 })
</script>

<template>
  <DemoPageHeading :title="title" />
  <WorkspaceSectionNav :label="t('navigation')" :items="[
    { label: t('audit'), current: kind === 'change', to: localePath('/audit') },
    { label: t('accessLog'), current: kind === 'access', to: localePath('/access-log') },
  ]" />
  <form class="audit-toolbar" @submit.prevent="runSearch">
    <gcds-input input-id="audit-search" name="audit-search" :label="copy.search" :lang="locale"
      :value="search" maxlength="120" validate-on="other" @keydown.enter="handleEnter" @gcdsInput="search = adminInput($event)" />
    <div class="audit-toolbar-actions">
      <gcds-button :lang="locale" type="submit">{{ copy.submitSearch }}</gcds-button>
      <gcds-button ref="filterButton" :lang="locale" type="button" button-role="secondary" @gcdsClick="openFilters">
        {{ copy.filters }}{{ filterCount ? ` (${filterCount})` : '' }}
      </gcds-button>
      <gcds-button v-if="queryText" :lang="locale" type="button" button-role="secondary" @gcdsClick="clearSearch">{{ copy.clearSearch }}</gcds-button>
    </div>
  </form>
  <ul v-if="filterSummary.length" class="audit-filter-summary" :aria-label="copy.filters">
    <li v-for="[label, value] in filterSummary" :key="label">{{ label }} · {{ value }}</li>
  </ul>
  <dialog ref="filterDialog" aria-labelledby="audit-filter-title" @close="!filterDialog?.open && filterButton?.focus()">
    <h2 id="audit-filter-title">{{ copy.filters }}</h2>
    <form novalidate @submit.prevent.stop="apply">
      <div class="audit-filters">
        <gcds-select select-id="audit-source" name="audit-source" :label="copy.source" :lang="locale"
          :value="draft.source" validate-on="other" @gcdsChange="draft.source = adminInput($event)">
          <option value="admin">{{ copy.admin }}</option>
          <option value="portal">{{ copy.portal }}</option>
        </gcds-select>
        <gcds-select select-id="audit-operation" name="audit-operation" :label="kind === 'change' ? copy.operation : copy.outcome" :lang="locale"
          :value="draft.operation" validate-on="other" @gcdsChange="draft.operation = adminInput($event)">
          <option value="">{{ copy.all }}</option>
          <option v-for="kind in (kind === 'change' ? ['INSERT', 'UPDATE', 'DELETE'] as const : ['success', 'failed'] as const)" :key="kind" :value="kind">{{ copy[kind] }}</option>
        </gcds-select>
        <gcds-input v-for="field in textFields" :key="filterSession + '-' + field.key"
          :input-id="field.key === 'requestId' ? 'audit-request' : 'audit-' + field.key" :name="'audit-' + field.key"
          :label="field.label" :lang="locale" :hint="field.hint" :maxlength="field.max"
          :value="draft[field.key]" validate-on="other" @keydown.enter="handleEnter" @gcdsInput="draft[field.key] = adminInput($event)" />
        <template v-if="kind === 'access'">
          <gcds-select select-id="audit-target" name="audit-target" :label="copy.target" :lang="locale"
            :value="draft.target" validate-on="other" @gcdsChange="draft.target = adminInput($event)">
            <option value="">{{ copy.all }}</option>
            <option value="admin">{{ copy.admin }}</option>
            <option value="portal">{{ copy.portal }}</option>
          </gcds-select>
          <gcds-select select-id="audit-transaction" name="audit-transaction" :label="copy.transaction" :lang="locale"
            :value="draft.transaction" validate-on="other" @gcdsChange="draft.transaction = adminInput($event)">
            <option value="">{{ copy.all }}</option>
            <option v-for="outcome in auditTransactionOutcomes" :key="outcome" :value="outcome">{{ copy[outcome] }}</option>
          </gcds-select>
        </template>
      </div>
      <gcds-error-message v-if="invalidFilters" message-id="audit-invalid-filters" role="alert">{{ copy.invalidFilters }}</gcds-error-message>
      <div class="dialog-actions">
        <gcds-button :lang="locale" type="submit">{{ copy.filter }}</gcds-button>
        <gcds-button :lang="locale" type="button" button-role="secondary" @gcdsClick="clear">{{ copy.clear }}</gcds-button>
        <gcds-button :lang="locale" type="button" button-role="secondary" @gcdsClick="filterDialog?.close()">{{ copy.cancel }}</gcds-button>
      </div>
    </form>
  </dialog>
  <p v-if="loading" role="status">{{ copy.loading }}</p>
  <template v-else-if="failure">
    <AdminRequestError :code="failure" />
    <gcds-button :lang="locale" button-role="secondary" @gcdsClick="load">{{ copy.retry }}</gcds-button>
  </template>
  <p v-else-if="!rows.length" role="status">{{ kind === 'change' ? copy.empty : copy.emptyAccess }}</p>
  <WorkspaceTable v-else mode="plain" :locale="locale" :caption="title" :columns="columns" :rows="rows"
    :row-key="row => row.item.id" :actions-label="copy.details">
    <template #actions="{ row }">
      <gcds-button :lang="locale" size="small" button-role="secondary" @gcdsClick="open(row.item, $event)">{{ copy.details }}<span class="audit-sr-only"> · {{ row.relation }} · {{ row.time }}</span></gcds-button>
    </template>
  </WorkspaceTable>
  <nav v-if="!loading && (cursors.length || result?.next)" class="audit-actions" :aria-label="title">
    <gcds-button v-if="cursors.length" :lang="locale" button-role="secondary" @gcdsClick="cursors.pop(); load()">{{ copy.previous }}</gcds-button>
    <gcds-button v-if="result?.next" :lang="locale" button-role="secondary" @gcdsClick="cursors.push(result.next); load()">{{ copy.next }}</gcds-button>
  </nav>
  <dialog ref="detailDialog" aria-labelledby="audit-detail-title" @close="closed">
    <template v-if="selected">
      <h2 id="audit-detail-title">{{ copy.details }} · {{ 'relation' in selected ? selected.relation : selected.operation }}</h2>
      <p>{{ copy.actor }} · {{ displayRecordId('person', selected.actor_id) || ('database_actor' in selected ? selected.database_actor : '—') }}</p>
      <p v-if="selected.request_id">{{ copy.request }} · {{ selected.request_id }}</p>
      <template v-if="'relation' in selected">
      <h3>{{ copy.before }}</h3>
      <pre>{{ selected.before_key ? JSON.stringify(auditRecordReferences(selected.relation, { ...selected.before_key, ...selected.before_values }), null, 2) : '—' }}</pre>
      <h3>{{ copy.after }}</h3>
      <pre>{{ selected.after_key ? JSON.stringify(auditRecordReferences(selected.relation, { ...selected.after_key, ...selected.after_values }), null, 2) : '—' }}</pre>
      </template>
      <dl v-else>
        <dt>{{ copy.target }}</dt><dd>{{ copy[selected.target] }}</dd>
        <dt>{{ copy.outcome }}</dt><dd>{{ copy[selected.outcome] }}</dd>
        <dt>{{ copy.transaction }}</dt><dd>{{ copy[selected.transaction_outcome] }}</dd>
        <dt>{{ copy.duration }}</dt><dd>{{ selected.duration_ms }} ms</dd>
        <dt>{{ copy.count }}</dt><dd>{{ selected.row_count ?? '—' }}</dd>
      </dl>
      <gcds-button autofocus :lang="locale" @gcdsClick="detailDialog?.close()">{{ copy.close }}</gcds-button>
    </template>
  </dialog>
</template>

<style scoped>
.audit-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--gcds-spacing-200) var(--gcds-spacing-300);
  margin-block-end: var(--gcds-spacing-400);
}
.audit-toolbar gcds-input {
  --gcds-input-margin: 0;
  flex: 0 1 24rem;
  min-inline-size: 0;
  max-inline-size: 100%;
}
.audit-toolbar-actions,.audit-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gcds-spacing-150);
}
.audit-filter-summary { display: flex; flex-wrap: wrap; gap: var(--gcds-spacing-100); list-style: none; padding: 0; margin: 0 0 var(--gcds-spacing-300); }
.audit-filter-summary li { background: var(--gcds-bg-light); padding: var(--gcds-spacing-75) var(--gcds-spacing-150); font: var(--gcds-font-text-small); overflow-wrap: anywhere; }
.audit-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.audit-toolbar-actions gcds-button { margin: 0; }
.audit-actions { margin-block-start: var(--gcds-spacing-300); }
.audit-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--gcds-spacing-150) var(--gcds-spacing-300);
}
.audit-filters gcds-input { --gcds-input-margin: 0; }
.audit-filters gcds-select { --gcds-select-margin: 0; }
dialog { max-width: min(40rem, calc(100% - 2rem)); max-height: 85vh; }
dialog pre, dialog p, dialog h2 { white-space: pre-wrap; overflow-wrap: anywhere; }
@media (width < 36rem) {
  .audit-toolbar gcds-input { flex-basis: 100%; }
  .audit-filters { grid-template-columns: minmax(0, 1fr); }
}
</style>

<script setup lang="ts">
import { z } from 'zod'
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

const { locale, t } = useLocale()
const copy = computed(() => locale.value === 'fr' ? {
  source: 'Application', admin: 'Administration', portal: 'Portail', operation: 'Opération', all: 'Toutes',
  time: 'Date et heure', relation: 'Table', actor: 'Acteur', request: 'Identifiant de la requête',
  details: 'Détails', close: 'Fermer', before: 'Avant', after: 'Après', next: 'Suivant', previous: 'Précédent',
  empty: 'Aucune modification ne correspond aux filtres.', loading: 'Chargement du journal…',
  retry: 'Réessayer', filter: 'Appliquer les filtres', clear: 'Effacer les filtres',
  target: 'Application cible', outcome: 'Résultat', success: 'Réussite', failed: 'Échec',
  transaction: 'Transaction', committed: 'Validée', rolled_back: 'Annulée', unknown: 'Inconnue',
  duration: 'Durée', count: 'Nombre de lignes', emptyAccess: 'Aucune requête ne correspond aux filtres.',
  INSERT: 'Création', UPDATE: 'Modification', DELETE: 'Suppression',
} : {
  source: 'Application', admin: 'Administration', portal: 'Portal', operation: 'Operation', all: 'All',
  time: 'Date and time', relation: 'Table', actor: 'Actor', request: 'Request ID',
  details: 'Details', close: 'Close', before: 'Before', after: 'After', next: 'Next', previous: 'Previous',
  empty: 'No changes match the filters.', loading: 'Loading audit history…',
  retry: 'Try again', filter: 'Apply filters', clear: 'Clear filters',
  target: 'Target application', outcome: 'Outcome', success: 'Success', failed: 'Failed',
  transaction: 'Transaction', committed: 'Committed', rolled_back: 'Rolled back', unknown: 'Unknown',
  duration: 'Duration', count: 'Row count', emptyAccess: 'No queries match the filters.',
  INSERT: 'Create', UPDATE: 'Update', DELETE: 'Delete',
})
const source = ref('admin')
const operation = ref('')
const requestId = ref('')
const applied = ref({ source: 'admin', operation: '', requestId: '' })
const cursors = ref<string[]>([])
const result = shallowRef<z.infer<typeof page>>()
const failure = ref<ReturnType<typeof adminFailure>>()
const loading = ref(false)
const selected = shallowRef<Entry>()
const detailDialog = useTemplateRef<HTMLDialogElement>('detailDialog')
let trigger: HTMLElement | undefined
let requestNumber = 0

const columns = computed(() => [
  { field: 'time', header: copy.value.time, rowHeader: true },
  { field: 'relation', header: props.kind === 'change' ? copy.value.relation : copy.value.target },
  { field: 'operation', header: copy.value.operation },
  ...(props.kind === 'access' ? [{ field: 'outcome', header: copy.value.outcome }] : []),
  { field: 'details', header: copy.value.details },
])
const rows = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' })
  return result.value?.items.map(item => ({
    time: format.format(new Date(item.occurred_at)), relation: 'relation' in item ? item.relation : copy.value[item.target],
    operation: 'relation' in item ? copy.value[item.operation] : item.operation,
    outcome: 'outcome' in item ? copy.value[item.outcome] : '', details: '',
  })) ?? []
})

async function load() {
  const request = ++requestNumber
  loading.value = true
  result.value = undefined
  failure.value = undefined
  const query = new URLSearchParams({ source: applied.value.source })
  if (applied.value.operation) query.set(props.kind === 'change' ? 'operation' : 'outcome', applied.value.operation)
  if (applied.value.requestId) query.set('requestId', applied.value.requestId)
  const cursor = cursors.value.at(-1)
  if (cursor) query.set('before', cursor)
  try {
    const endpoint = props.kind === 'change' ? '/api/audit' : '/api/audit/access'
    const response = await adminRequest(endpoint + '?' + query, page)
    if (request === requestNumber) result.value = response
  } catch (error) {
    if (request === requestNumber) failure.value = adminFailure(error)
  } finally {
    if (request === requestNumber) loading.value = false
  }
}

function apply() {
  applied.value = { source: source.value, operation: operation.value, requestId: requestId.value.trim() }
  cursors.value = []
  void load()
}

function clear() {
  source.value = 'admin'
  operation.value = ''
  requestId.value = ''
  apply()
}

async function open(item: Entry, event: Event) {
  trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  selected.value = item
  await nextTick()
  detailDialog.value?.showModal()
}

function closed() {
  selected.value = undefined
  trigger?.focus()
  trigger = undefined
}

onMounted(load)
onBeforeUnmount(() => { requestNumber += 1 })
</script>

<template>
  <DemoPageHeading :title="title" />
  <div class="audit-filters">
    <gcds-select select-id="audit-source" name="audit-source" :label="copy.source" :lang="locale"
      :value="source" validate-on="other" @gcdsChange="source = adminInput($event)">
      <option value="admin">{{ copy.admin }}</option>
      <option value="portal">{{ copy.portal }}</option>
    </gcds-select>
    <gcds-select select-id="audit-operation" name="audit-operation" :label="kind === 'change' ? copy.operation : copy.outcome" :lang="locale"
      :value="operation" validate-on="other" @gcdsChange="operation = adminInput($event)">
      <option value="">{{ copy.all }}</option>
      <option v-for="kind in (kind === 'change' ? ['INSERT', 'UPDATE', 'DELETE'] as const : ['success', 'failed'] as const)" :key="kind" :value="kind">{{ copy[kind] }}</option>
    </gcds-select>
    <gcds-input input-id="audit-request" name="audit-request" :label="copy.request" :lang="locale"
      :value="requestId" validate-on="other" @gcdsInput="requestId = adminInput($event)" />
  </div>
  <div class="audit-actions">
    <gcds-button :lang="locale" @gcdsClick="apply">{{ copy.filter }}</gcds-button>
    <gcds-button :lang="locale" button-role="secondary" @gcdsClick="clear">{{ copy.clear }}</gcds-button>
  </div>
  <p v-if="loading" role="status">{{ copy.loading }}</p>
  <template v-else-if="failure">
    <AdminRequestError :code="failure" />
    <gcds-button :lang="locale" button-role="secondary" @gcdsClick="load">{{ copy.retry }}</gcds-button>
  </template>
  <p v-else-if="!rows.length" role="status">{{ kind === 'change' ? copy.empty : copy.emptyAccess }}</p>
  <gcds-table v-else :lang="locale" :columns.prop="columns" :data.prop="rows">
    <div v-for="(item, index) in result?.items" :key="item.id" :slot="`cell-${index}-details`">
      <gcds-button :lang="locale" size="small" button-role="secondary" @gcdsClick="open(item, $event)">{{ copy.details }}</gcds-button>
    </div>
  </gcds-table>
  <nav v-if="!loading && (cursors.length || result?.next)" class="audit-actions" :aria-label="title">
    <gcds-button v-if="cursors.length" :lang="locale" button-role="secondary" @gcdsClick="cursors.pop(); load()">{{ copy.previous }}</gcds-button>
    <gcds-button v-if="result?.next" :lang="locale" button-role="secondary" @gcdsClick="cursors.push(result.next); load()">{{ copy.next }}</gcds-button>
  </nav>
  <dialog ref="detailDialog" aria-labelledby="audit-detail-title" @close="closed">
    <template v-if="selected">
      <h2 id="audit-detail-title">{{ copy.details }} · {{ 'relation' in selected ? selected.relation : selected.operation }}</h2>
      <p>{{ copy.actor }} · {{ selected.actor_id ?? ('database_actor' in selected ? selected.database_actor : '—') }}</p>
      <p v-if="selected.request_id">{{ copy.request }} · {{ selected.request_id }}</p>
      <template v-if="'relation' in selected">
      <h3>{{ copy.before }}</h3>
      <pre>{{ selected.before_key ? JSON.stringify({ ...selected.before_key, ...selected.before_values }, null, 2) : '—' }}</pre>
      <h3>{{ copy.after }}</h3>
      <pre>{{ selected.after_key ? JSON.stringify({ ...selected.after_key, ...selected.after_values }, null, 2) : '—' }}</pre>
      </template>
      <dl v-else>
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
.audit-filters,.audit-actions { display: flex; flex-wrap: wrap; gap: var(--gcds-spacing-300); margin-block-end: var(--gcds-spacing-300); }
.audit-actions { margin-block-start: var(--gcds-spacing-300); }
dialog { max-width: min(40rem, calc(100% - 2rem)); max-height: 85vh; }
dialog pre, dialog p, dialog h2 { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>

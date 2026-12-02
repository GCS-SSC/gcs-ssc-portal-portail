import { computed, toRaw, watch } from 'vue'
import { z } from 'zod'
import { createFormSection, createFormsState, createLocalForm, maximumForms, parseFormsState, validateDefinition, publishFormRevision, saveFormDraft } from '../domain/forms'
import type { FormAssociation, FormCollaboration, FormRecord, FormsEnvelope, OrganizationType } from '../domain/forms'
import type { SurveyDefinition } from '../survey'
import { ADMIN_DEMO_STORAGE_KEYS } from './useAdminDemo'

type StorageStatus = 'ready' | 'temporary' | 'recovery'
type WorkingForm = { record: FormRecord; definition: SurveyDefinition; nextQuestionSequence: number }
type Bucket = { state: FormsEnvelope; status: StorageStatus }

const agencyBucketsSchema = z.record(z.string().startsWith('agency-'), z.unknown())

export function useForms() {
  const { resetGeneration } = useAdminDemo()
  const { isRoot, activeAgency, actorId, agencyEditors } = useAdminTenancy()
  const { opportunities, records } = useAgencyFunding()
  const streams = computed(() => records.value.filter(item => item.kind === 'stream'))
  const agencyId = computed(() => isRoot.value ? null : activeAgency.value?.id ?? null)
  const buckets = useState<Record<string, Bucket>>('admin-form-buckets', () => ({}))
  const generation = useState('admin-form-buckets-generation', () => resetGeneration.value)
  const savedAgencyGeneration = useState<number>('admin-agency-forms-saved-generation', () => 0)
  const bucket = computed(() => agencyId.value ? buckets.value[agencyId.value] : undefined)
  const storageKey = (id: string) => id === 'agency-manual' ? ADMIN_DEMO_STORAGE_KEYS.forms : ADMIN_DEMO_STORAGE_KEYS.agencyForms

  function readAgencyBuckets(raw: string | null) {
    return raw === null ? {} : agencyBucketsSchema.parse(JSON.parse(raw))
  }

  function load(id: string): Bucket {
    const state = createFormsState(id)
    if (!import.meta.client) return { state, status: 'ready' }
    let raw: string | null
    try { raw = localStorage.getItem(storageKey(id)) }
    catch { return { state, status: 'temporary' } }
    if (raw === null) return { state, status: 'ready' }
    if (resetGeneration.value !== 0 && (id === 'agency-manual' || savedAgencyGeneration.value !== resetGeneration.value))
      return { state, status: 'temporary' }
    try {
      const input: unknown = id === 'agency-manual' ? JSON.parse(raw) : readAgencyBuckets(raw)[id]
      if (input === undefined) return { state, status: 'ready' }
      const restored = parseFormsState(input, id)
      if (restored.kind === 'valid') return { state: restored.state, status: 'ready' }
    } catch { /* Keep corrupt storage until explicit recovery. */ }
    return { state, status: 'recovery' }
  }

  function ensureCurrent() {
    if (generation.value !== resetGeneration.value) {
      buckets.value = {}
      generation.value = resetGeneration.value
    }
    const id = agencyId.value
    if (id && !buckets.value[id]) buckets.value[id] = load(id)
  }

  function persist(id: string, current: Bucket, explicitRecovery = false) {
    if (!import.meta.client || current.status === 'recovery' && !explicitRecovery) return
    try {
      const key = storageKey(id)
      if (id === 'agency-manual') localStorage.setItem(key, JSON.stringify(current.state))
      else {
        const raw = localStorage.getItem(key)
        const stored = agencyBucketsSchema.safeParse(parseJson(raw))
        if (!stored.success && raw !== null && !explicitRecovery) {
          current.status = 'recovery'
          return
        }
        const entries = stored.success && savedAgencyGeneration.value === resetGeneration.value ? stored.data : {}
        localStorage.setItem(key, JSON.stringify({ ...entries, [id]: current.state }))
        savedAgencyGeneration.value = resetGeneration.value
      }
      current.status = 'ready'
    } catch { current.status = 'temporary' }
  }

  function create(association: FormAssociation, input?: unknown) {
    const id = agencyId.value
    const current = bucket.value
    if (!id || !current || current.state.forms.length >= maximumForms) return null
    const section = current.state.sections.find(item => item.id === association.sectionId)
    if (association.opportunityId !== undefined
      ? !opportunities.value.some(item => item.id === association.opportunityId)
      : !section || !streams.value.some(item => item.id === section.streamId)) return null
    const imported = input === undefined ? undefined : validateDefinition(input, id)
    if (imported?.kind === 'invalid') return null
    const record = createLocalForm({ imported: imported?.definition, agencyId: id, association, forms: toRaw(current.state.forms), at: new Date().toISOString() })
    current.state.forms.push(record)
    persist(id, current)
    return record
  }

  function createSection(streamId: string, input: unknown) {
    const id = agencyId.value
    const current = bucket.value
    if (!id || !current || !streams.value.some(stream => stream.id === streamId)) return null
    const section = createFormSection({ sections: current.state.sections, streamId, input })
    if (!section) return null
    current.state.sections.push(section)
    persist(id, current)
    return section
  }

  function isCollaborator(record: FormRecord) {
    const collaboration = record.collaboration
    return !collaboration || collaboration.collaborators.includes(actorId.value)
      || !agencyEditors.value.some(member => collaboration.collaborators.includes(member.id))
  }

  function activeEditor(record: FormRecord) {
    return agencyEditors.value.find(member => member.id === record.collaboration?.editorId)
  }

  function canEdit(record: FormRecord) {
    return !record.collaboration || isCollaborator(record) && activeEditor(record)?.id === actorId.value
  }

  function setCollaboration(record: FormRecord, collaboration: FormCollaboration) {
    const id = agencyId.value
    const current = bucket.value
    if (!id || !current || !current.state.forms.includes(record) || !isCollaborator(record)
      || activeEditor(record) && !canEdit(record)) return false
    const editors = new Set(agencyEditors.value.map(member => member.id))
    if (!collaboration.collaborators.length || collaboration.collaborators.some(member => !editors.has(member))
      || collaboration.editorId && !collaboration.collaborators.includes(collaboration.editorId)) return false
    record.collaboration = collaboration
    persist(id, current)
    return true
  }

  function addOrganizationType(name: OrganizationType['name']) {
    const id = agencyId.value
    const current = bucket.value
    const clean = { en: name.en.trim(), fr: name.fr.trim() }
    if (!id || !current || activeAgency.value?.source !== 'manual' || !clean.en || !clean.fr || clean.en.length > 100 || clean.fr.length > 100) return null
    const entries = current.state.organizationTypes ?? []
    if (entries.length >= 50 || entries.some(item => item.name.en === clean.en || item.name.fr === clean.fr)) return null
    const item = { id: `local-type-${entries.length + 1}`, name: clean }
    current.state.organizationTypes = [...entries, item]
    persist(id, current)
    return item
  }

  function commit(input: WorkingForm, command: typeof saveFormDraft | typeof publishFormRevision) {
    const id = agencyId.value
    const current = bucket.value
    const record = toRaw(input.record)
    if (!id || !current || !canEdit(record) || !current.state.forms.some(entry => toRaw(entry) === record)) return null
    const result = command({ ...input, agencyId: id, record, definition: toRaw(input.definition), at: new Date().toISOString() })
    if (result.kind !== 'invalid') {
      current.state.forms = current.state.forms.map(entry => toRaw(entry) === record ? result.record : entry)
      persist(id, current)
    }
    return result
  }

  function recover() {
    const id = agencyId.value
    const current = bucket.value
    if (!id || !current) return
    current.state = createFormsState(id)
    persist(id, current, true)
  }

  watch([agencyId, resetGeneration], ensureCurrent, { immediate: true, flush: 'sync' })
  return {
    agencyId, opportunities, streams,
    sections: computed(() => bucket.value?.state.sections ?? []),
    forms: computed(() => bucket.value?.state.forms ?? []),
    storageStatus: computed(() => bucket.value?.status ?? 'ready'),
    create, createSection, recover, canEdit, isCollaborator, activeEditor, setCollaboration, addOrganizationType,
    organizationTypes: computed(() => bucket.value?.state.organizationTypes ?? []),
    save: (input: WorkingForm) => commit(input, saveFormDraft),
    publish: (input: WorkingForm) => commit(input, publishFormRevision),
  }
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return {}
  try { return JSON.parse(raw) } catch { return undefined }
}

import { computed, toRaw, watch } from 'vue'
import { createFormsState, createLocalForm, maximumForms, parseFormsState, publishFormRevision, saveFormDraft } from '../domain/forms'
import type { FormRecord, FormsEnvelope } from '../domain/forms'
import type { SurveyDefinition } from '../survey'

const storageKey = 'gcs-ssc-admin-forms-demo-v1'
type StorageStatus = 'ready' | 'temporary' | 'recovery'
type WorkingForm = { record: FormRecord; definition: SurveyDefinition; nextQuestionSequence: number }

export function useForms() {
  const demo = useAdminDemo()
  const state = useState<FormsEnvelope>('admin-forms-catalogue', createFormsState)
  const storageStatus = useState<StorageStatus>('admin-forms-storage', () => 'ready')
  const initialized = useState<boolean>('admin-forms-initialized', () => false)
  const appliedGeneration = useState<number>('admin-forms-generation', () => 0)

  function persist(explicitRecovery = false) {
    if (!import.meta.client || (storageStatus.value === 'recovery' && !explicitRecovery)) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(state.value))
      storageStatus.value = 'ready'
    } catch {
      storageStatus.value = 'temporary'
    }
  }

  function ensureCurrent() {
    if (appliedGeneration.value !== demo.resetGeneration.value) {
      state.value = createFormsState()
      appliedGeneration.value = demo.resetGeneration.value
      initialized.value = true
      persist(true)
      return
    }
    if (initialized.value || !import.meta.client) return
    initialized.value = true
    let raw: string | null
    try { raw = localStorage.getItem(storageKey) }
    catch { storageStatus.value = 'temporary'; return }
    if (raw === null) return
    try {
      const input: unknown = JSON.parse(raw)
      const restored = parseFormsState(input)
      if (restored.kind === 'valid') state.value = restored.state
      else storageStatus.value = 'recovery'
    } catch { storageStatus.value = 'recovery' }
  }

  function replaceRecord(record: FormRecord) {
    state.value = { version: 1, forms: state.value.forms.map(current => current.id === record.id ? record : current) }
    persist()
  }

  function create() {
    ensureCurrent()
    if (state.value.forms.length >= maximumForms) return null
    const record = createLocalForm({ forms: toRaw(state.value.forms), at: new Date().toISOString() })
    state.value = { version: 1, forms: [...state.value.forms, record] }
    persist()
    return record
  }

  function save(input: WorkingForm) {
    ensureCurrent()
    const result = saveFormDraft({ ...input, record: toRaw(input.record), definition: toRaw(input.definition), at: new Date().toISOString() })
    if (result.kind === 'saved') replaceRecord(result.record)
    return result
  }

  function publish(input: WorkingForm) {
    ensureCurrent()
    const result = publishFormRevision({ ...input, record: toRaw(input.record), definition: toRaw(input.definition), at: new Date().toISOString() })
    if (result.kind === 'published') replaceRecord(result.record)
    return result
  }

  function recover() {
    ensureCurrent()
    state.value = createFormsState()
    persist(true)
  }

  ensureCurrent()
  watch(demo.resetGeneration, ensureCurrent)
  return { forms: computed(() => state.value.forms), storageStatus: computed(() => storageStatus.value), create, save, publish, recover }
}

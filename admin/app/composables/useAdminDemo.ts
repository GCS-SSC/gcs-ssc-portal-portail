import { TENANCY_STORAGE_KEY } from '../domain/tenancy'

export const ADMIN_DEMO_STORAGE_KEYS = Object.freeze({
  forms: 'gcs-ssc-admin-forms-demo-v1',
  agencyForms: 'gcs-ssc-admin-agency-forms-demo-v1',
  organizations: 'gcs-ssc-admin-organizations-demo-v1',
  portalSetup: 'gcs-ssc-admin-portal-setup-demo-v1',
  tenancy: TENANCY_STORAGE_KEY,
  funding: 'gcs-ssc-admin-funding-demo-v1'
})
type ConfirmationKind = 'discard' | 'reset'
type ResetResult = { kind: 'complete' } | { kind: 'temporary' }

export function clearAdminDemoStorage(storage: Pick<Storage, 'removeItem'>): ResetResult {
  let cleared = true
  for (const key of Object.values(ADMIN_DEMO_STORAGE_KEYS)) {
    try { storage.removeItem(key) } catch { cleared = false }
  }
  return { kind: cleared ? 'complete' : 'temporary' }
}

// This client-only app has one active confirmation dialog.
let pendingPromise: Promise<boolean> | null = null
let pendingResolve: ((accepted: boolean) => void) | null = null

export function useAdminDemo() {
  const dirty = useState('admin-demo-dirty', () => false)
  const resetGeneration = useState('admin-demo-reset-generation', () => 0)
  const confirmation = useState<ConfirmationKind | null>('admin-demo-confirmation', () => null)
  function setDirty(value: boolean) { dirty.value = value }
  function request(kind: ConfirmationKind): Promise<boolean> {
    if (pendingPromise) return pendingPromise
    confirmation.value = kind
    pendingPromise = new Promise<boolean>(resolve => { pendingResolve = resolve })
    return pendingPromise
  }
  function resolveConfirmation(accepted: boolean) {
    const resolve = pendingResolve
    pendingResolve = null
    pendingPromise = null
    confirmation.value = null
    resolve?.(accepted)
  }
  function resetDemo(): ResetResult {
    let result: ResetResult
    try { result = clearAdminDemoStorage(window.localStorage) }
    catch { result = { kind: 'temporary' } }
    setDirty(false)
    resetGeneration.value += 1
    return result
  }
  return {
    dirty: readonly(dirty), setDirty,
    requestDiscard: () => dirty.value ? request('discard') : Promise.resolve(true),
    resetGeneration: readonly(resetGeneration),
    confirmation: readonly(confirmation),
    requestReset: () => request('reset'), resolveConfirmation, resetDemo
  }
}

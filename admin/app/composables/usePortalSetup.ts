import { portalSetupSchema } from '~/domain/portalSetup'
import type { PortalProfile } from '~/domain/portalSetup'
import { ADMIN_DEMO_STORAGE_KEYS } from './useAdminDemo'

const profiles = shallowRef<Record<string, PortalProfile>>({})
const storageStatus = ref<'ready' | 'recovery' | 'temporary'>('ready')
let appliedResetGeneration = 0
let initialized = false

export function usePortalSetup() {
  const { activeAgency, isRoot } = useAdminTenancy()
  const { resetGeneration } = useAdminDemo()

  function applyReset(generation: number) {
    if (generation === appliedResetGeneration) return
    appliedResetGeneration = generation
    initialized = true
    profiles.value = {}
    storageStatus.value = 'ready'
  }

  applyReset(resetGeneration.value)
  watch(resetGeneration, applyReset, { flush: 'sync' })

  if (!initialized && import.meta.client) {
    initialized = true
    let stored: string | null = null
    try { stored = window.localStorage.getItem(ADMIN_DEMO_STORAGE_KEYS.portalSetup) }
    catch { storageStatus.value = 'temporary' }
    if (stored !== null) {
      try { profiles.value = portalSetupSchema.parse(JSON.parse(stored)).profiles }
      catch { storageStatus.value = 'recovery' }
    }
  }

  const editableAgencyId = computed(() =>
    !isRoot.value && activeAgency.value?.source === 'manual' ? activeAgency.value.id : null
  )
  const savedProfile = computed(() => editableAgencyId.value ? profiles.value[editableAgencyId.value] : undefined)

  function save(agencyId: string, profile: PortalProfile) {
    if (agencyId !== editableAgencyId.value) return 'denied'
    if (storageStatus.value === 'recovery') return 'recovery'
    const updated = { ...profiles.value, [agencyId]: profile }
    profiles.value = updated
    try {
      window.localStorage.setItem(ADMIN_DEMO_STORAGE_KEYS.portalSetup, JSON.stringify({ version: 1, profiles: updated }))
      storageStatus.value = 'ready'
    } catch {
      storageStatus.value = 'temporary'
    }
    return storageStatus.value
  }

  return { activeAgency, isRoot, savedProfile, save, storageStatus: readonly(storageStatus) }
}

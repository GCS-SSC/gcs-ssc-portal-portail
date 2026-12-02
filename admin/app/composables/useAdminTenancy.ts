import { computed, readonly, ref, shallowRef, watch } from 'vue'
import { initialTenancy } from '~/data/tenancy'
import {
  agencyForActor, changeAgencyMember, createFundingAgency, ROOT_ACTOR_ID, TENANCY_STORAGE_KEY, tenancySchema
} from '~/domain/tenancy'
import type { FundingAgency } from '~/domain/tenancy'
import { accessCopy } from '~/locales/access'

const state = shallowRef(initialTenancy)
const actorId = ref('')
const storageStatus = ref<'ready' | 'recovery' | 'temporary'>('ready')
let initialized = false
let appliedResetGeneration = 0
const actorSessionKey = 'gcs-ssc-admin-actor-demo-v1'

function canSelectActor(id: string) {
  return id === ROOT_ACTOR_ID || agencyForActor(state.value, id) !== null
}

function restoreActor() {
  let savedActor: string | null = null
  try { savedActor = window.sessionStorage.getItem(actorSessionKey) }
  catch { /* Persona selection still works for this page. */ }
  actorId.value = savedActor && canSelectActor(savedActor) ? savedActor : ''
}

function restore() {
  if (initialized || !import.meta.client) return
  initialized = true
  let saved: string | null
  try { saved = window.localStorage.getItem(TENANCY_STORAGE_KEY) }
  catch { storageStatus.value = 'temporary'; restoreActor(); return }
  if (saved === null) { restoreActor(); return }
  try {
    const value: unknown = JSON.parse(saved)
    state.value = tenancySchema.parse(value)
  } catch {
    storageStatus.value = 'recovery'
  }
  restoreActor()
}

function recordId(prefix: 'agency' | 'member') {
  return `${prefix}-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`
}

function persist() {
  try {
    window.localStorage.setItem(TENANCY_STORAGE_KEY, JSON.stringify(state.value))
    storageStatus.value = 'ready'
  } catch {
    storageStatus.value = 'temporary'
  }
}

export function getAdminActorId() {
  restore()
  return actorId.value
}

export function useAdminTenancy() {
  const { locale } = useLocale()
  const { resetGeneration } = useAdminDemo()
  restore()

  function applyReset(generation: number) {
    if (generation === appliedResetGeneration) return
    appliedResetGeneration = generation
    state.value = initialTenancy
    signOut()
    try {
      const saved = window.localStorage.getItem(TENANCY_STORAGE_KEY)
      storageStatus.value = saved === null ? 'ready' : 'temporary'
    } catch {
      storageStatus.value = 'temporary'
    }
  }
  applyReset(resetGeneration.value)
  watch(resetGeneration, applyReset, { flush: 'sync' })

  const agencies = computed(() => state.value.agencies)
  const isRoot = computed(() => actorId.value === ROOT_ACTOR_ID)
  const activeAgency = computed(() => agencyForActor(state.value, actorId.value))
  const actorOptions = computed(() => {
    const messages = accessCopy(locale.value)
    return [
      { id: ROOT_ACTOR_ID, label: messages.rootActor },
      ...state.value.members.flatMap(member => {
        if (member.role !== 'admin') return []
        const agency = agencies.value.find(item => item.id === member.agencyId)
        return agency ? [{ id: member.id, label: `${member.name} · ${agency.name}` }] : []
      })
    ]
  })

  function signOut() {
    actorId.value = ''
    try { window.sessionStorage.removeItem(actorSessionKey) }
    catch { /* The in-memory persona is already cleared. */ }
  }

  function selectActor(id: string) {
    if (!canSelectActor(id)) return false
    actorId.value = id
    try { window.sessionStorage.setItem(actorSessionKey, id) }
    catch { /* Persona selection still works for this page. */ }
    return true
  }

  function commit(result: ReturnType<typeof changeAgencyMember>) {
    if (result.kind === 'error') return result.error
    if (storageStatus.value === 'recovery') return 'unavailable'
    state.value = result.state
    persist()
    return null
  }

  return {
    activeAgency, agencies, isRoot, actorOptions, actorId: readonly(actorId), selectActor, signOut,
    storageStatus: readonly(storageStatus),
    agencyEditors: computed(() => state.value.members.filter(member => member.role === 'admin' && member.agencyId === activeAgency.value?.id)),
    membersFor: (agencyId: string) => {
      if (!isRoot.value && activeAgency.value?.id !== agencyId) return []
      const role = isRoot.value ? 'admin' : 'staff'
      return state.value.members.filter(member => member.agencyId === agencyId && member.role === role)
    },
    createAgency: (details: Pick<FundingAgency, 'name' | 'source'>) => {
      const id = recordId('agency')
      const error = commit(createFundingAgency({ state: state.value, actorId: actorId.value, agency: { id, ...details } }))
      return { id, error }
    },
    addMember: (agencyId: string, details: { name: string; email: string }) =>
      commit(changeAgencyMember({ state: state.value, actorId: actorId.value, agencyId, change: { kind: 'add', id: recordId('member'), ...details } })),
    changeMember: (agencyId: string, change: Exclude<Parameters<typeof changeAgencyMember>[0]['change'], { kind: 'add' }>) =>
      commit(changeAgencyMember({ state: state.value, actorId: actorId.value, agencyId, change }))
  }
}

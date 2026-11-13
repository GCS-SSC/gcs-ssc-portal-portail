import { readonly, shallowRef, watch } from 'vue'
import { createOrganizationRepository, organizationDetail } from '~/domain/organizations'
import type { LinkChange, OrganizationLinkState, OrganizationStorageStatus } from '~/domain/organizations'
import { initialOrganizationLinks, organizationSources } from '~/data/organizations'

// This app is client-only. One owner keeps temporary saved links across route changes.
let repository: ReturnType<typeof createOrganizationRepository> | null = null
let appliedResetGeneration = 0
const savedState = shallowRef<OrganizationLinkState>(structuredClone(initialOrganizationLinks))
const storageStatus = shallowRef<OrganizationStorageStatus>('ready')

function sync() {
  if (!repository) return
  savedState.value = repository.state()
  storageStatus.value = repository.status()
}

function initialize() {
  if (repository || !import.meta.client) return
  let storage: Pick<Storage, 'getItem' | 'setItem'> | null = null
  try { storage = window.localStorage } catch { /* The repository reports temporary mode. */ }
  repository = createOrganizationRepository({ sources: organizationSources, initialState: initialOrganizationLinks, storage })
  sync()
}

export function useOrganizations() {
  const { resetGeneration } = useAdminDemo()
  initialize()

  function applyResetGeneration(generation: number) {
    initialize()
    if (!repository || generation === appliedResetGeneration) return
    appliedResetGeneration = generation
    repository.reset()
    sync()
  }

  applyResetGeneration(resetGeneration.value)
  watch(resetGeneration, applyResetGeneration)

  function changeLink(change: LinkChange) {
    initialize()
    if (!repository) throw new Error('Organization links are available only in the browser')
    const result = repository.change(change)
    sync()
    return result
  }

  return {
    sources: organizationSources,
    state: readonly(savedState),
    storageStatus: readonly(storageStatus),
    detail: (portalOrganizationId: string) => organizationDetail({ sources: organizationSources, state: savedState.value, portalOrganizationId }),
    changeLink,
  }
}

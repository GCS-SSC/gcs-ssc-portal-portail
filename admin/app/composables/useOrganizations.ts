import { computed, shallowRef, watch } from 'vue'
import { createOrganizationRepository, organizationDetail } from '~/domain/organizations'
import type { LinkChange, OrganizationCommitResult, OrganizationLinkState, OrganizationSources, OrganizationStorageStatus } from '~/domain/organizations'
import { initialOrganizationLinks, organizationSources } from '~/data/organizations'

const emptySources: OrganizationSources = { portalOrganizations: [], gcsOrganizations: [], agreements: [], claims: [], forecasts: [] }
const emptyState: OrganizationLinkState = { version: 1, links: [] }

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
  const { activeAgency, isRoot } = useAdminTenancy()
  const available = computed(() => !isRoot.value && activeAgency.value?.id === 'agency-manual')
  const sources = computed(() => available.value ? organizationSources : emptySources)
  const state = computed(() => available.value ? savedState.value : emptyState)

  function applyResetGeneration() {
    if (available.value) initialize()
    const generation = resetGeneration.value
    if (!repository || generation === appliedResetGeneration) return
    appliedResetGeneration = generation
    repository.reset()
    sync()
  }

  watch([available, resetGeneration], applyResetGeneration, { immediate: true, flush: 'sync' })

  function changeLink(change: LinkChange): OrganizationCommitResult {
    if (!available.value || !repository) return { kind: 'invalid', reason: 'unknown-portal', persistence: 'ready' }
    const result = repository.change(change)
    sync()
    return result
  }

  return {
    available, sources,
    storageStatus: computed(() => available.value ? storageStatus.value : 'ready'),
    detail: (portalOrganizationId: string) => organizationDetail({ sources: sources.value, state: state.value, portalOrganizationId }),
    changeLink,
  }
}

import { extensionFundingRecords, manualFundingRecords } from '~/data/agencyFunding'
import { childKinds, fundingFields, fundingStorageSchema } from '~/domain/agencyFunding'
import type { FundingCatalogueRecord, FundingKind, FundingRecord, AgencyFundingState } from '~/domain/agencyFunding'
import { ADMIN_DEMO_STORAGE_KEYS } from '~/composables/useAdminDemo'

type SaveFunding = {
  agencyId: string
  kind: FundingKind
  parentId: string | null
  id: string | null
  fields: Pick<FundingRecord, 'title' | 'amountCents' | 'description' | 'outcomeId'>
}

function initialFunding(): AgencyFundingState {
  return { version: 1, agencies: { 'agency-manual': structuredClone(manualFundingRecords) } }
}

export function useAgencyFunding() {
  const { activeAgency } = useAdminTenancy()
  const { resetGeneration } = useAdminDemo()
  const state = useState('agency-funding', initialFunding)
  const storageStatus = useState<'ready' | 'temporary' | 'recovery'>('agency-funding-storage', () => 'ready')
  const loadedGeneration = useState<number | null>('agency-funding-generation', () => null)

  function syncGeneration(generation: number) {
    if (!import.meta.client || loadedGeneration.value === generation) return
    const restore = loadedGeneration.value === null && generation === 0
    loadedGeneration.value = generation
    state.value = initialFunding()
    let raw: string | null
    try { raw = window.localStorage.getItem(ADMIN_DEMO_STORAGE_KEYS.funding) }
    catch {
      storageStatus.value = 'temporary'
      return
    }
    storageStatus.value = raw === null || restore ? 'ready' : 'temporary'
    if (!restore || raw === null) return
    try {
      const parsed = fundingStorageSchema.safeParse(JSON.parse(raw))
      if (parsed.success) {
        state.value = parsed.data
        return
      }
    } catch { /* Recovery keeps the original storage intact until Reset demo. */ }
    storageStatus.value = 'recovery'
  }
  syncGeneration(resetGeneration.value)
  watch(resetGeneration, syncGeneration, { flush: 'sync' })

  const records = computed(() => {
    const agency = activeAgency.value
    if (!agency) return []
    if (agency.source === 'extension') return agency.id === 'agency-extension' ? extensionFundingRecords : []
    return Object.hasOwn(state.value.agencies, agency.id) ? state.value.agencies[agency.id] ?? [] : []
  })
  const opportunities = computed<readonly FundingCatalogueRecord<'opportunity'>[]>(() => records.value.flatMap(item =>
    item.kind === 'opportunity' ? [{ ...item, kind: 'opportunity', title: { ...item.title } }] : []
  ))

  const streams = computed<readonly FundingCatalogueRecord<'stream'>[]>(() => records.value.flatMap(item =>
    item.kind === 'stream' ? [{ ...item, kind: 'stream', title: { ...item.title } }] : []
  ))

  const editable = computed(() => activeAgency.value?.source === 'manual' && storageStatus.value !== 'recovery')

  function save(input: SaveFunding): string | null {
    const agency = activeAgency.value
    if (!editable.value || agency?.id !== input.agencyId) return null
    const fields = fundingFields.safeParse(input.fields)
    if (!fields.success || ((input.kind === 'lineItem') !== (fields.data.amountCents !== null))) return null
    const entries = records.value
    const existing = entries.find(item => item.id === input.id)
    if (input.id !== null && (existing?.kind !== input.kind || existing.parentId !== input.parentId)) return null
    const parent = entries.find(item => item.id === input.parentId)
    if (input.parentId === null ? input.kind !== 'program' : !parent || !childKinds[parent.kind].includes(input.kind)) return null

    if (input.kind === 'program' && !fields.data.description) return null
    if (input.kind === 'activity') {
      const outcome = entries.find(item => item.id === fields.data.outcomeId)
      if (outcome?.kind !== 'outcome' || outcome.parentId !== parent?.parentId) return null
    } else if (fields.data.outcomeId !== undefined) return null

    let id = input.id
    if (id === null) {
      let sequence = entries.length + 1
      id = `${agency.id}-${input.kind}-${sequence}`
      while (entries.some(item => item.id === id)) {
        sequence += 1
        id = `${agency.id}-${input.kind}-${sequence}`
      }
    }
    const nextRecord = { ...fields.data, id, kind: input.kind, parentId: input.parentId }
    const next: AgencyFundingState = {
      version: 1,
      agencies: {
        ...state.value.agencies,
        [agency.id]: existing ? entries.map(item => item.id === id ? nextRecord : item) : [...entries, nextRecord],
      },
    }
    state.value = next
    try {
      window.localStorage.setItem(ADMIN_DEMO_STORAGE_KEYS.funding, JSON.stringify(next))
      storageStatus.value = 'ready'
    } catch { storageStatus.value = 'temporary' }
    return id
  }

  return { activeAgency, opportunities, streams, records: readonly(records), storageStatus: readonly(storageStatus), editable, save }
}

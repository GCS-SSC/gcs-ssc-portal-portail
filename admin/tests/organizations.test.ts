import { describe, expect, test } from 'bun:test'
import {
  ORGANIZATION_STORAGE_KEY,
  changeOrganizationLink,
  createOrganizationDraft,
  createOrganizationLinkStateSchema,
  createOrganizationRepository,
  gcsOrganizationIdSchema,
  organizationDetail,
  organizationSourcesSchema,
  portalOrganizationIdSchema,
} from '../app/domain/organizations'
import type { LinkResult, OrganizationDetail, OrganizationLinkState, StoragePort } from '../app/domain/organizations'
import { initialOrganizationLinks, organizationSources } from '../app/data/organizations'

const north = portalOrganizationIdSchema.parse('portal-org-north')
const maple = portalOrganizationIdSchema.parse('portal-org-maple')
const northGcs = gcsOrganizationIdSchema.parse('gcs-org-1002')
const mapleGcs = gcsOrganizationIdSchema.parse('gcs-org-1001')
const now = '2026-11-11T15:00:00.000Z'

function change(state: OrganizationLinkState, portalOrganizationId = north, gcsOrganizationId: typeof northGcs | null = northGcs, expectedGcsOrganizationId: typeof northGcs | null = null): LinkResult {
  return changeOrganizationLink({ state, sources: organizationSources, portalOrganizationId, gcsOrganizationId, expectedGcsOrganizationId, now })
}

function changedState(result: LinkResult): OrganizationLinkState {
  if (result.kind !== 'changed') throw new Error(`Expected a changed relation, received ${result.kind}`)
  return result.state
}

function foundDetail(state: OrganizationLinkState, portalOrganizationId: string): Extract<OrganizationDetail, { kind: 'found' }> {
  const detail = organizationDetail({ state, sources: organizationSources, portalOrganizationId })
  if (detail.kind !== 'found') throw new Error('Expected an existing fictional Portal organization')
  return detail
}

class MemoryStorage implements StoragePort {
  readonly values: Map<string, string>
  writes = 0
  constructor(initial: Record<string, string> = {}) { this.values = new Map(Object.entries(initial)) }
  getItem(key: string): string | null { return this.values.get(key) ?? null }
  setItem(key: string, value: string): void { this.writes += 1; this.values.set(key, value) }
}

function repository(storage: StoragePort | null) {
  return createOrganizationRepository({ sources: organizationSources, initialState: initialOrganizationLinks, storage, now: () => now })
}

describe('organization links', () => {
  test('keeps Portal and GCS identities in separate domains', () => {
    expect(portalOrganizationIdSchema.safeParse('gcs-org-1001').success).toBe(false)
    expect(gcsOrganizationIdSchema.safeParse('portal-org-maple').success).toBe(false)
    expect(foundDetail(initialOrganizationLinks, maple).gcsOrganization?.id).toBe('gcs-org-1001')
  })

  test('keeps every source fixture immutable at runtime', () => {
    const organization = organizationSources.gcsOrganizations.find(record => record.id === mapleGcs)
    if (!organization) throw new Error('Missing fixture')
    expect(Reflect.set(organization.name, 'en', 'Changed')).toBe(false)
    expect(Reflect.set(organizationSources.agreements, 'length', 0)).toBe(false)
    expect(organization.name.en).toBe('Maple Community Services')
    expect(organizationSources.agreements).toHaveLength(3)
  })

  test('links one Portal organization and derives only its committed GCS context', () => {
    const state = changedState(change(initialOrganizationLinks))
    const detail = foundDetail(state, north)
    expect(initialOrganizationLinks.links).toHaveLength(2)
    expect(state.links).toHaveLength(3)
    expect(state.links.filter(link => link.portalOrganizationId !== north)).toEqual(initialOrganizationLinks.links)
    expect(detail.gcsOrganization?.id).toBe('gcs-org-1002')
    expect(detail.agreements.map(agreement => agreement.id)).toEqual(['gcs-agreement-2026-003'])
    expect(detail.claims.map(claim => claim.agreementId)).toEqual(['gcs-agreement-2026-003'])
    expect(detail.forecasts.map(forecast => forecast.agreementId)).toEqual(['gcs-agreement-2026-003'])
  })

  test('replaces only the selected relation and allows shared GCS targets in the demo', () => {
    const first = changedState(change(initialOrganizationLinks))
    const state = changedState(change(first, north, mapleGcs, northGcs))
    expect(state.links.filter(link => link.portalOrganizationId === north)).toHaveLength(1)
    expect(state.links.filter(link => link.gcsOrganizationId === mapleGcs)).toHaveLength(2)
    expect(foundDetail(state, north).agreements.map(agreement => agreement.reference)).toEqual(['DEMO-GC-2026-001', 'DEMO-GC-2026-002'])
    expect(createOrganizationLinkStateSchema(organizationSources).safeParse(state).success).toBe(true)
  })

  test('repeated same-target confirmation is idempotent', () => {
    const state = changedState(change(initialOrganizationLinks))
    const repeated = change(state, north, northGcs, null)
    expect(repeated.kind).toBe('unchanged')
    if (repeated.kind === 'unchanged') expect(repeated.state).toBe(state)
  })

  test('rejects a stale different target without changing saved context', () => {
    const state = changedState(change(initialOrganizationLinks))
    const before = structuredClone(state)
    expect(change(state, north, mapleGcs, null)).toEqual({ kind: 'stale' })
    expect(state).toEqual(before)
    expect(foundDetail(state, north).gcsOrganization?.id).toBe('gcs-org-1002')
  })

  test('unlink removes only the relation and repeated unlink is unchanged', () => {
    const state = changedState(change(initialOrganizationLinks, maple, null, mapleGcs))
    expect(state.links).toEqual(initialOrganizationLinks.links.filter(link => link.portalOrganizationId !== maple))
    const detail = foundDetail(state, maple)
    expect(detail.link).toBeNull()
    expect(detail.gcsOrganization).toBeNull()
    expect(detail.agreements).toEqual([])
    expect(detail.claims).toEqual([])
    expect(detail.forecasts).toEqual([])
    expect(change(state, maple, null, mapleGcs).kind).toBe('unchanged')
  })

  test('rejects unknown references and invalid command timestamps', () => {
    expect(change(initialOrganizationLinks, portalOrganizationIdSchema.parse('portal-org-missing'))).toEqual({ kind: 'invalid', reason: 'unknown-portal' })
    expect(change(initialOrganizationLinks, north, gcsOrganizationIdSchema.parse('gcs-org-missing'))).toEqual({ kind: 'invalid', reason: 'unknown-gcs' })
    expect(changeOrganizationLink({ state: initialOrganizationLinks, sources: organizationSources, portalOrganizationId: north, gcsOrganizationId: northGcs, expectedGcsOrganizationId: null, now: '2026-02-30T00:00:00.000Z' })).toEqual({ kind: 'invalid', reason: 'invalid-time' })
  })

  test('record changes create fresh selection while unsaved selection never changes GCS context', () => {
    const mapleDraft = createOrganizationDraft({ state: initialOrganizationLinks, sources: organizationSources, portalOrganizationId: maple })
    if (mapleDraft.kind !== 'editing') throw new Error('Missing fixture draft')
    const unsaved = { ...mapleDraft, selectedGcsOrganizationId: northGcs }
    const northDraft = createOrganizationDraft({ state: initialOrganizationLinks, sources: organizationSources, portalOrganizationId: north })
    expect(unsaved.selectedGcsOrganizationId).toBe('gcs-org-1002')
    expect(northDraft).toEqual({ kind: 'editing', portalOrganizationId: north, selectedGcsOrganizationId: '' })
    expect(foundDetail(initialOrganizationLinks, maple).gcsOrganization?.id).toBe('gcs-org-1001')
    expect(createOrganizationDraft({ state: initialOrganizationLinks, sources: organizationSources, portalOrganizationId: 'missing' }).kind).toBe('missing')
  })

  test('link changes leave source organizations and financial records unchanged', () => {
    const before = JSON.stringify(organizationSources)
    const first = changedState(change(initialOrganizationLinks))
    const second = changedState(change(first, north, mapleGcs, northGcs))
    changedState(change(second, north, null, mapleGcs))
    expect(JSON.stringify(organizationSources)).toBe(before)
  })
})

describe('organization source and storage boundaries', () => {
  test('rejects duplicate source IDs and orphaned agreement/claim/forecast records', () => {
    const duplicate = { ...organizationSources, portalOrganizations: [...organizationSources.portalOrganizations, ...organizationSources.portalOrganizations] }
    const orphanAgreement = { ...organizationSources, agreements: organizationSources.agreements.map(agreement => ({ ...agreement, gcsOrganizationId: 'gcs-org-missing' })) }
    const orphanClaim = { ...organizationSources, claims: organizationSources.claims.map(claim => ({ ...claim, agreementId: 'gcs-agreement-missing' })) }
    const orphanForecast = { ...organizationSources, forecasts: organizationSources.forecasts.map(forecast => ({ ...forecast, agreementId: 'gcs-agreement-missing' })) }
    for (const input of [duplicate, orphanAgreement, orphanClaim, orphanForecast]) expect(organizationSourcesSchema.safeParse(input).success).toBe(false)
  })

  test('rejects unknown versions, extra data, repeated Portal links and broken target references', () => {
    const schema = createOrganizationLinkStateSchema(organizationSources)
    const first = initialOrganizationLinks.links.find(link => link.portalOrganizationId === maple)
    if (!first) throw new Error('Missing fixture link')
    const invalid: unknown[] = [null, [], {}, { ...initialOrganizationLinks, version: 2 }, { ...initialOrganizationLinks, sourceOrganizations: [] }, { version: 1, links: [first, first] }, { version: 1, links: [{ ...first, gcsOrganizationId: 'gcs-org-missing' }] }, { version: 1, links: [{ ...first, portalOrganizationId: 'gcs-org-1001' }] }, { version: 1, links: [{ ...first, linkedAt: '2026-02-30T00:00:00.000Z' }] }, { version: 1, links: [{ ...first, source: {} }] }]
    for (const input of invalid) expect(schema.safeParse(input).success).toBe(false)
    expect(schema.safeParse({ version: 1, links: [{ ...first, linkedAt: '2026-11-11T10:00:00-05:00' }] }).success).toBe(true)
  })

  test('saved links resume after reopening without persisting source records', () => {
    const storage = new MemoryStorage({ unrelated: 'keep-me' })
    const first = repository(storage)
    expect(first.change({ portalOrganizationId: north, gcsOrganizationId: northGcs, expectedGcsOrganizationId: null }).kind).toBe('changed')
    const reopened = repository(storage)
    const detail = reopened.detail(north)
    expect(detail.kind === 'found' ? detail.gcsOrganization?.id : null).toBe('gcs-org-1002')
    const raw = storage.getItem(ORGANIZATION_STORAGE_KEY)
    if (raw === null) throw new Error('Expected saved link data')
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(['links', 'version'])
    expect(storage.getItem('unrelated')).toBe('keep-me')
    const before = storage.writes
    first.change({ portalOrganizationId: north, gcsOrganizationId: northGcs, expectedGcsOrganizationId: null })
    expect(storage.writes).toBe(before)
  })

  test('reading state cannot mutate repository-owned relations', () => {
    const saved = repository(new MemoryStorage())
    const snapshot = saved.state()
    Reflect.set(snapshot.links, 'length', 0)
    expect(saved.state().links).toHaveLength(2)
  })

  test('mutating an initial or changed detail link cannot alter the saved repository target', () => {
    const storage = new MemoryStorage()
    const saved = repository(storage)
    const initial = saved.detail(maple)
    if (initial.kind !== 'found' || initial.link === null) throw new Error('Missing initial fixture link')
    Reflect.set(initial.link, 'gcsOrganizationId', northGcs)
    const initialAgain = saved.detail(maple)
    expect(initialAgain.kind === 'found' ? initialAgain.link?.gcsOrganizationId : null).toBe('gcs-org-1001')
    expect(initialAgain.kind === 'found' ? initialAgain.gcsOrganization?.id : null).toBe('gcs-org-1001')

    expect(saved.change({ portalOrganizationId: north, gcsOrganizationId: northGcs, expectedGcsOrganizationId: null }).kind).toBe('changed')
    const changed = saved.detail(north)
    if (changed.kind !== 'found' || changed.link === null) throw new Error('Missing saved link')
    Reflect.set(changed.link, 'gcsOrganizationId', mapleGcs)
    const changedAgain = saved.detail(north)
    expect(changedAgain.kind === 'found' ? changedAgain.link?.gcsOrganizationId : null).toBe('gcs-org-1002')
    expect(saved.state().links.find(link => link.portalOrganizationId === north)?.gcsOrganizationId).toBe('gcs-org-1002')
    expect(repository(storage).detail(north)).toEqual(changedAgain)
  })

  test('corrupt data is preserved until explicit reset while temporary links remain usable', () => {
    const raw = '{broken'
    const storage = new MemoryStorage({ [ORGANIZATION_STORAGE_KEY]: raw, unrelated: 'keep-me' })
    const saved = repository(storage)
    expect(saved.status()).toBe('recovery')
    expect(saved.change({ portalOrganizationId: north, gcsOrganizationId: northGcs, expectedGcsOrganizationId: null }).persistence).toBe('recovery')
    expect(storage.getItem(ORGANIZATION_STORAGE_KEY)).toBe(raw)
    const detail = saved.detail(north)
    expect(detail.kind === 'found' ? detail.gcsOrganization?.id : null).toBe('gcs-org-1002')
    expect(saved.reset()).toBe('ready')
    expect(saved.state()).toEqual(initialOrganizationLinks)
    expect(repository(storage).state()).toEqual(initialOrganizationLinks)
    expect(storage.getItem('unrelated')).toBe('keep-me')
  })

  test('valid JSON with an invalid schema is also kept until explicit reset', () => {
    const raw = JSON.stringify({ version: 99, links: [] })
    const storage = new MemoryStorage({ [ORGANIZATION_STORAGE_KEY]: raw })
    const saved = repository(storage)
    expect(saved.status()).toBe('recovery')
    saved.change({ portalOrganizationId: north, gcsOrganizationId: northGcs, expectedGcsOrganizationId: null })
    expect(storage.getItem(ORGANIZATION_STORAGE_KEY)).toBe(raw)
    expect(saved.reset()).toBe('ready')
    expect(repository(storage).status()).toBe('ready')
  })

  test('denied storage reads and writes keep local link commands usable', () => {
    const blocked: StoragePort = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
    const blockedWrites: StoragePort = { getItem() { return null }, setItem() { throw new Error('denied') } }
    for (const storage of [null, blocked, blockedWrites]) {
      const saved = repository(storage)
      expect(saved.change({ portalOrganizationId: north, gcsOrganizationId: northGcs, expectedGcsOrganizationId: null }).kind).toBe('changed')
      expect(saved.status()).toBe('temporary')
      const detail = saved.detail(north)
      expect(detail.kind === 'found' ? detail.gcsOrganization?.id : null).toBe('gcs-org-1002')
    }
  })
})

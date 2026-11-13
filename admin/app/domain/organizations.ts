import { z } from 'zod'

export const ORGANIZATION_STORAGE_KEY = 'gcs-ssc-admin-organizations-demo-v1'

export const localeSchema = z.enum(['en', 'fr'])
export const bilingualTextSchema = z.object({ en: z.string().min(1), fr: z.string().min(1) }).strict().readonly()
export const portalOrganizationIdSchema = z.string().regex(/^portal-org-[a-z0-9-]+$/).brand<'PortalOrganizationId'>()
export const gcsOrganizationIdSchema = z.string().regex(/^gcs-org-[a-z0-9-]+$/).brand<'GcsOrganizationId'>()
export const gcsAgreementIdSchema = z.string().regex(/^gcs-agreement-[a-z0-9-]+$/).brand<'GcsAgreementId'>()
const instantSchema = z.iso.datetime({ offset: true })
const amountMinorSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

export const portalOrganizationSchema = z.object({
  id: portalOrganizationIdSchema,
  name: bilingualTextSchema,
  reference: z.string().min(1),
  city: bilingualTextSchema,
}).strict().readonly()

export const gcsOrganizationSchema = z.object({
  id: gcsOrganizationIdSchema,
  name: bilingualTextSchema,
  reference: z.string().min(1),
  city: bilingualTextSchema,
}).strict().readonly()

export const gcsAgreementSchema = z.object({
  id: gcsAgreementIdSchema,
  gcsOrganizationId: gcsOrganizationIdSchema,
  reference: z.string().min(1),
  title: bilingualTextSchema,
  amountMinor: amountMinorSchema,
  currency: z.literal('CAD'),
  status: bilingualTextSchema,
}).strict().readonly()

export const gcsFinancialRecordSchema = z.object({
  id: z.string().min(1),
  agreementId: gcsAgreementIdSchema,
  reference: z.string().min(1),
  title: bilingualTextSchema,
  amountMinor: amountMinorSchema,
  currency: z.literal('CAD'),
  status: bilingualTextSchema,
}).strict().readonly()

export const organizationSourcesSchema = z.object({
  portalOrganizations: z.array(portalOrganizationSchema).readonly(),
  gcsOrganizations: z.array(gcsOrganizationSchema).readonly(),
  agreements: z.array(gcsAgreementSchema).readonly(),
  claims: z.array(gcsFinancialRecordSchema).readonly(),
  forecasts: z.array(gcsFinancialRecordSchema).readonly(),
}).strict().superRefine((sources, context) => {
  const collections: readonly [string, readonly { readonly id: string }[]][] = [
    ['portalOrganizations', sources.portalOrganizations],
    ['gcsOrganizations', sources.gcsOrganizations],
    ['agreements', sources.agreements],
    ['claims', sources.claims],
    ['forecasts', sources.forecasts],
  ]
  for (const [collectionName, collection] of collections) {
    if (new Set(collection.map(record => record.id)).size !== collection.length) {
      context.addIssue({ code: 'custom', path: [collectionName], message: 'Source record identifiers must be unique within their collection' })
    }
  }
  const organizations = new Set(sources.gcsOrganizations.map(organization => organization.id))
  const agreements = new Set(sources.agreements.map(agreement => agreement.id))
  sources.agreements.forEach((agreement, index) => {
    if (!organizations.has(agreement.gcsOrganizationId)) context.addIssue({ code: 'custom', path: ['agreements', index, 'gcsOrganizationId'], message: 'Unknown source organization' })
  })
  for (const collectionName of ['claims', 'forecasts']) {
    const records = collectionName === 'claims' ? sources.claims : sources.forecasts
    records.forEach((record, index) => {
      if (!agreements.has(record.agreementId)) context.addIssue({ code: 'custom', path: [collectionName, index, 'agreementId'], message: 'Unknown source agreement' })
    })
  }
}).readonly()

export const organizationLinkSchema = z.object({
  portalOrganizationId: portalOrganizationIdSchema,
  gcsOrganizationId: gcsOrganizationIdSchema,
  linkedAt: instantSchema,
}).strict().readonly()

const organizationLinkStateSchema = z.object({
  version: z.literal(1),
  links: z.array(organizationLinkSchema).readonly(),
}).strict()

export type Locale = z.infer<typeof localeSchema>
export type BilingualText = z.infer<typeof bilingualTextSchema>
export type PortalOrganizationId = z.infer<typeof portalOrganizationIdSchema>
export type GcsOrganizationId = z.infer<typeof gcsOrganizationIdSchema>
export type GcsAgreementId = z.infer<typeof gcsAgreementIdSchema>
export type PortalOrganization = z.infer<typeof portalOrganizationSchema>
export type GcsOrganization = z.infer<typeof gcsOrganizationSchema>
export type GcsAgreement = z.infer<typeof gcsAgreementSchema>
export type GcsFinancialRecord = z.infer<typeof gcsFinancialRecordSchema>
export type OrganizationSources = z.infer<typeof organizationSourcesSchema>
export type OrganizationLink = z.infer<typeof organizationLinkSchema>
export type OrganizationLinkState = Readonly<z.infer<typeof organizationLinkStateSchema>>
export type OrganizationStorageStatus = 'ready' | 'temporary' | 'recovery'
export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>

export function createOrganizationLinkStateSchema(sources: OrganizationSources) {
  const portalIds = new Set(sources.portalOrganizations.map(organization => organization.id))
  const gcsIds = new Set(sources.gcsOrganizations.map(organization => organization.id))
  return organizationLinkStateSchema.superRefine((state, context) => {
    const seen = new Set<PortalOrganizationId>()
    state.links.forEach((link, index) => {
      if (!portalIds.has(link.portalOrganizationId)) context.addIssue({ code: 'custom', path: ['links', index, 'portalOrganizationId'], message: 'Unknown Portal organization' })
      if (!gcsIds.has(link.gcsOrganizationId)) context.addIssue({ code: 'custom', path: ['links', index, 'gcsOrganizationId'], message: 'Unknown GCS organization' })
      if (seen.has(link.portalOrganizationId)) context.addIssue({ code: 'custom', path: ['links', index, 'portalOrganizationId'], message: 'A Portal organization can have only one GCS target in this demo' })
      seen.add(link.portalOrganizationId)
    })
  }).readonly()
}

export type OrganizationDetail = Readonly<{ kind: 'missing'; requestedId: string }> | Readonly<{
  kind: 'found'
  portalOrganization: PortalOrganization
  link: OrganizationLink | null
  gcsOrganization: GcsOrganization | null
  agreements: readonly GcsAgreement[]
  claims: readonly GcsFinancialRecord[]
  forecasts: readonly GcsFinancialRecord[]
}>

export type OrganizationDraft = Readonly<{ kind: 'missing'; requestedId: string }> | Readonly<{
  kind: 'editing'
  portalOrganizationId: PortalOrganizationId
  selectedGcsOrganizationId: GcsOrganizationId | ''
}>

export type LinkChange = Readonly<{
  portalOrganizationId: PortalOrganizationId
  gcsOrganizationId: GcsOrganizationId | null
  expectedGcsOrganizationId: GcsOrganizationId | null
}>

export type LinkResult = Readonly<{ kind: 'changed'; state: OrganizationLinkState }> | Readonly<{ kind: 'unchanged'; state: OrganizationLinkState }> | Readonly<{ kind: 'stale' }> | Readonly<{ kind: 'invalid'; reason: 'unknown-portal' | 'unknown-gcs' | 'invalid-time' }>
export type OrganizationCommitResult = LinkResult & Readonly<{ persistence: OrganizationStorageStatus }>

export function organizationDetail({ state, sources, portalOrganizationId }: { state: OrganizationLinkState; sources: OrganizationSources; portalOrganizationId: string }): OrganizationDetail {
  const portalOrganization = sources.portalOrganizations.find(organization => organization.id === portalOrganizationId)
  if (!portalOrganization) return { kind: 'missing', requestedId: portalOrganizationId }
  const committedLink = state.links.find(candidate => candidate.portalOrganizationId === portalOrganization.id)
  const link = committedLink ? { ...committedLink } : null
  const gcsOrganization = link ? sources.gcsOrganizations.find(organization => organization.id === link.gcsOrganizationId) ?? null : null
  const agreements = gcsOrganization ? sources.agreements.filter(agreement => agreement.gcsOrganizationId === gcsOrganization.id) : []
  const agreementIds = new Set(agreements.map(agreement => agreement.id))
  return { kind: 'found', portalOrganization, link, gcsOrganization, agreements, claims: sources.claims.filter(claim => agreementIds.has(claim.agreementId)), forecasts: sources.forecasts.filter(forecast => agreementIds.has(forecast.agreementId)) }
}

export function createOrganizationDraft({ state, sources, portalOrganizationId }: { state: OrganizationLinkState; sources: OrganizationSources; portalOrganizationId: string }): OrganizationDraft {
  const detail = organizationDetail({ state, sources, portalOrganizationId })
  return detail.kind === 'missing' ? detail : { kind: 'editing', portalOrganizationId: detail.portalOrganization.id, selectedGcsOrganizationId: detail.link?.gcsOrganizationId ?? '' }
}

export function changeOrganizationLink({ state, sources, portalOrganizationId, gcsOrganizationId, expectedGcsOrganizationId, now }: LinkChange & { state: OrganizationLinkState; sources: OrganizationSources; now: string }): LinkResult {
  if (!sources.portalOrganizations.some(organization => organization.id === portalOrganizationId)) return { kind: 'invalid', reason: 'unknown-portal' }
  if (gcsOrganizationId !== null && !sources.gcsOrganizations.some(organization => organization.id === gcsOrganizationId)) return { kind: 'invalid', reason: 'unknown-gcs' }
  const currentTarget = state.links.find(link => link.portalOrganizationId === portalOrganizationId)?.gcsOrganizationId ?? null
  if (currentTarget === gcsOrganizationId) return { kind: 'unchanged', state }
  if (currentTarget !== expectedGcsOrganizationId) return { kind: 'stale' }
  if (!instantSchema.safeParse(now).success) return { kind: 'invalid', reason: 'invalid-time' }
  const links = state.links.filter(link => link.portalOrganizationId !== portalOrganizationId)
  if (gcsOrganizationId !== null) links.push({ portalOrganizationId, gcsOrganizationId, linkedAt: now })
  return { kind: 'changed', state: { version: 1, links } }
}

export function createOrganizationRepository({ sources, initialState, storage, now = () => new Date().toISOString() }: { sources: OrganizationSources; initialState: OrganizationLinkState; storage: StoragePort | null; now?: () => string }) {
  let state = structuredClone(initialState)
  let persistence: OrganizationStorageStatus = 'ready'
  if (!storage) persistence = 'temporary'
  else {
    try {
      const raw = storage.getItem(ORGANIZATION_STORAGE_KEY)
      if (raw !== null) {
        let value: unknown
        try { value = JSON.parse(raw) } catch { persistence = 'recovery' }
        if (persistence !== 'recovery') {
          const parsed = createOrganizationLinkStateSchema(sources).safeParse(value)
          if (parsed.success) state = parsed.data
          else persistence = 'recovery'
        }
      }
    } catch { persistence = 'temporary' }
  }
  function persist(): void {
    if (persistence === 'recovery') return
    if (!storage) { persistence = 'temporary'; return }
    try { storage.setItem(ORGANIZATION_STORAGE_KEY, JSON.stringify(state)); persistence = 'ready' }
    catch { persistence = 'temporary' }
  }
  return {
    state: (): OrganizationLinkState => structuredClone(state),
    status: (): OrganizationStorageStatus => persistence,
    detail: (portalOrganizationId: string): OrganizationDetail => organizationDetail({ state, sources, portalOrganizationId }),
    change: (change: LinkChange): OrganizationCommitResult => {
      const result = changeOrganizationLink({ state, sources, ...change, now: now() })
      if (result.kind === 'changed') { state = result.state; persist() }
      return { ...result, persistence }
    },
    reset: (): OrganizationStorageStatus => { state = structuredClone(initialState); persistence = 'ready'; persist(); return persistence },
  }
}

export type OrganizationRepository = ReturnType<typeof createOrganizationRepository>

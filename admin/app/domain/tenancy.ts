import { z } from 'zod'

export const TENANCY_STORAGE_KEY = 'gcs-ssc-admin-tenancy-demo-v2'
export const ROOT_ACTOR_ID = '807'
export const DEFAULT_ACTOR_ID = '806'

export const accessNameSchema = z.string().trim().min(1).max(100)
export const accessEmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254))
export const agencySourceSchema = z.enum(['manual', 'extension'])
export const agencyIdSchema = z.string().regex(/^(?:[1-9][0-9]*|agency-[a-z0-9-]+)$/)
const agencySchema = z.strictObject({
  id: agencyIdSchema,
  name: accessNameSchema,
  source: agencySourceSchema
}).readonly()
const memberSchema = z.strictObject({
  id: z.string().regex(/^(?:[1-9][0-9]*|member-[a-z0-9-]{2,})$/),
  agencyId: agencyIdSchema,
  name: accessNameSchema,
  email: accessEmailSchema,
  role: z.enum(['admin', 'staff'])
}).readonly()

export const tenancySchema = z.strictObject({
  version: z.literal(1),
  agencies: z.array(agencySchema).readonly(),
  members: z.array(memberSchema).readonly()
}).refine(({ agencies, members }) => {
  const agencyIds = new Set(agencies.map(agency => agency.id))
  return agencyIds.size === agencies.length
    && new Set(agencies.map(agency => agency.name.toLowerCase())).size === agencies.length
    && new Set(members.map(member => member.id)).size === members.length
    && members.every(member => agencyIds.has(member.agencyId))
    && new Set(members.map(member => JSON.stringify([member.agencyId, member.email]))).size === members.length
}).readonly()

export type FundingAgency = z.infer<typeof agencySchema>
export type AgencyMember = z.infer<typeof memberSchema>
export type TenancyState = z.infer<typeof tenancySchema>
export type AccessError = 'invalidName' | 'invalidEmail' | 'duplicateAgency' | 'duplicateEmail' | 'unavailable'
type AccessResult = { kind: 'saved'; state: TenancyState } | { kind: 'error'; error: AccessError }
type MemberChange =
  | { kind: 'add'; id: string; name: string; email: string }
  | { kind: 'edit'; id: string; name: string; email: string }
  | { kind: 'remove'; id: string }

export function agencyForActor(state: TenancyState, actorId: string): FundingAgency | null {
  const admin = state.members.find(member => member.role === 'admin' && member.id === actorId)
  return state.agencies.find(agency => agency.id === admin?.agencyId) ?? null
}

export function createFundingAgency({ state, actorId, agency }: {
  state: TenancyState; actorId: string; agency: FundingAgency
}): AccessResult {
  if (actorId !== ROOT_ACTOR_ID) return { kind: 'error', error: 'unavailable' }
  const name = accessNameSchema.safeParse(agency.name)
  if (!name.success) return { kind: 'error', error: 'invalidName' }
  if (state.agencies.some(existing => existing.name.toLowerCase() === name.data.toLowerCase())) {
    return { kind: 'error', error: 'duplicateAgency' }
  }
  const candidate = tenancySchema.safeParse({ ...state, agencies: [...state.agencies, { ...agency, name: name.data }] })
  return candidate.success ? { kind: 'saved', state: candidate.data } : { kind: 'error', error: 'unavailable' }
}

export function changeAgencyMember({ state, actorId, agencyId, change }: {
  state: TenancyState; actorId: string; agencyId: string; change: MemberChange
}): AccessResult {
  const role = actorId === ROOT_ACTOR_ID ? 'admin' : 'staff'
  const canManage = role === 'admin'
    ? state.agencies.some(agency => agency.id === agencyId)
    : agencyForActor(state, actorId)?.id === agencyId
  const existing = state.members.find(member => member.id === change.id)
  if (!canManage || (change.kind === 'add' ? !!existing : existing?.agencyId !== agencyId || existing.role !== role)
    || (role === 'admin' && change.kind === 'edit')) {
    return { kind: 'error', error: 'unavailable' }
  }
  if (change.kind === 'remove') {
    return { kind: 'saved', state: { ...state, members: state.members.filter(member => member.id !== change.id) } }
  }
  const name = accessNameSchema.safeParse(change.name)
  if (!name.success) return { kind: 'error', error: 'invalidName' }
  const email = accessEmailSchema.safeParse(change.email)
  if (!email.success) return { kind: 'error', error: 'invalidEmail' }
  if (state.members.some(member => member.agencyId === agencyId && member.email === email.data && member.id !== change.id)) {
    return { kind: 'error', error: 'duplicateEmail' }
  }
  const updated = { id: change.id, agencyId, role, name: name.data, email: email.data }
  const members = change.kind === 'add' ? [...state.members, updated] : state.members.map(member => member.id === change.id ? updated : member)
  const candidate = tenancySchema.safeParse({ ...state, members })
  return candidate.success ? { kind: 'saved', state: candidate.data } : { kind: 'error', error: 'unavailable' }
}

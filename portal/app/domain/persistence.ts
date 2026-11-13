import { createSeedState } from './fixtures'
import { demoStateSchema } from './models'
import type { DemoState } from './models'
import { z } from 'zod'
// Keep the owned key stable so Reset also replaces earlier identity fields.
export const STORAGE_KEY = 'gcs-ssc-portal-demo-v1'
export type LoadResult = { kind: 'fresh' | 'restored' | 'migrated'; state: DemoState } | { kind: 'corrupt' | 'unavailable'; state: DemoState; message: string }
const previousIdentitySchema = z.object({
  version: z.literal(1),
  people: z.array(z.object({ id: z.string(), name: z.string(), email: z.email() }).strict()),
  invitations: z.array(z.object({ id: z.string(), organizationId: z.string(), name: z.string(), email: z.email(), role: z.enum(['owner', 'admin', 'member']), status: z.enum(['pending', 'accepted']), personId: z.string().nullable() }).strict()),
  nextId: z.number().int().positive(),
}).passthrough()

function migratePreviousIdentities(value: unknown): DemoState | null {
  const previous = previousIdentitySchema.safeParse(value)
  if (!previous.success) return null
  const source = previous.data
  const nameOnly = (name: string) => name.trim() && !name.includes('@') ? name.trim() : 'Demo person'
  const people = source.people.map(person => ({ id: person.id, name: nameOnly(person.name) }))
  const recipientIds = new Map(source.people.map(person => [person.email.toLowerCase(), person.id]))
  let nextId = source.nextId
  const invitations = source.invitations.map(invitation => {
    let personId = recipientIds.get(invitation.email.toLowerCase())
    if (!personId) {
      while (people.some(person => person.id === `person-${nextId}`)) nextId++
      personId = `person-${nextId++}`
      people.push({ id: personId, name: nameOnly(invitation.name) })
      recipientIds.set(invitation.email.toLowerCase(), personId)
    }
    return { id: invitation.id, organizationId: invitation.organizationId, name: nameOnly(invitation.name), role: invitation.role, status: invitation.status, personId }
  })
  const current = demoStateSchema.safeParse({ ...source, version: 2, people, invitations, nextId })
  return current.success ? current.data : null
}

export function readDemoState(raw: string | null): LoadResult {
  if (raw === null) return { kind: 'fresh', state: createSeedState() }
  try {
    const value: unknown = JSON.parse(raw)
    const parsed = demoStateSchema.safeParse(value)
    if (parsed.success) return { kind: 'restored', state: parsed.data }
    const migrated = migratePreviousIdentities(value)
    if (migrated) return { kind: 'migrated', state: migrated }
  } catch { /* Recovery preserves the stored value until an explicit reset. */ }
  return { kind: 'corrupt', state: createSeedState(), message: 'Saved demo data could not be read. Reset demo to recover; the saved value has not been overwritten.' }
}
export function loadDemoState(storage: Pick<Storage, 'getItem' | 'setItem'>): LoadResult {
  try {
    const result = readDemoState(storage.getItem(STORAGE_KEY))
    if (result.kind === 'migrated') {
      try { storage.setItem(STORAGE_KEY, JSON.stringify(result.state)) }
      catch { return { kind: 'unavailable', state: result.state, message: 'identity-migration-unavailable' } }
    }
    return result
  }
  catch { return { kind: 'unavailable', state: createSeedState(), message: 'Browser storage is unavailable. Changes will last for this session only.' } }
}
export function saveDemoState(storage: Pick<Storage, 'setItem'>, state: DemoState): { ok: true } | { ok: false; message: string } {
  try {
    const parsed = demoStateSchema.safeParse(state)
    if (!parsed.success) return { ok: false, message: 'Demo data is inconsistent and could not be saved. Reset demo to recover.' }
    storage.setItem(STORAGE_KEY, JSON.stringify(parsed.data)); return { ok: true }
  } catch { return { ok: false, message: 'Browser storage is unavailable or full. Changes will last for this session only.' } }
}

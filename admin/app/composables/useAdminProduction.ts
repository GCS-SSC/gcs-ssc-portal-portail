import { readApiError } from 'gcs-common-api-errors'
import { z } from 'zod'
import { adminProfile } from '~/domain/production'

const sessionSchema = z.object({
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
}).nullable()

export function adminInput(event: Event) {
  return event instanceof CustomEvent && typeof event.detail === 'string' ? event.detail : ''
}

export async function adminRequest<T>(path: string, schema: z.ZodType<T>, options?: {
  method: 'POST' | 'PUT' | 'DELETE'
  body: Record<string, unknown>
  timeout?: number
}): Promise<T> {
  return schema.parse(await $fetch<unknown>(path, { ...options, retry: 0, cache: 'no-store' }))
}

export function adminFailure(error: unknown) {
  const { status, data } = readApiError(error)
  if (status === 503 && data?.code === 'PUBLICATION_AUDIT_REVIEW_REQUIRED') return 'publicationReviewRequired'
  switch (status) {
    case 400: case 422: return 'invalid'
    case 401: return 'expired'
    case 403: return 'forbidden'
    case 404: return 'missing'
    case 409: return 'conflict'
    default: return 'unavailable'
  }
}

export function useAdminProduction() {
  const busy = useState('admin-auth-busy', () => false)
  const signOutFailed = useState('admin-sign-out-failed', () => false)
  const session = useState<z.infer<typeof sessionSchema> | undefined>('admin-production-session', () => undefined)

  const profile = useState<z.infer<typeof adminProfile> | undefined>('admin-production-profile', () => undefined)
  const profileRequest = useState('admin-profile-request', () => 0)
  const unverifiedAgencies = useState<string[]>('admin-unverified-agencies', () => [])

  async function refreshProfile({ deniedAgencyId }: { deniedAgencyId?: string } = {}) {
    if (deniedAgencyId && !unverifiedAgencies.value.includes(deniedAgencyId)) unverifiedAgencies.value.push(deniedAgencyId)
    const current = ++profileRequest.value
    const identity = session.value
    const refreshed = await adminRequest('/v1/access/me', adminProfile)
    if (current !== profileRequest.value || session.value !== identity) return
    profile.value = refreshed
    unverifiedAgencies.value = []
  }

  async function refresh() {
    session.value = await adminRequest('/v1/auth/get-session', sessionSchema)
    if (session.value) await refreshProfile()
    else profile.value = undefined
    return session.value
  }

  async function signIn(email: string, password: string) {
    await $fetch('/v1/auth/sign-in/email', {
      method: 'POST', body: { email, password, rememberMe: false }, retry: 0,
    })
    session.value = undefined
    profile.value = undefined
    unverifiedAgencies.value = []
    const current = await refresh()
    if (current) signOutFailed.value = false
    return current
  }

  async function signOut() {
    await $fetch('/v1/auth/sign-out', { method: 'POST', retry: 0 })
    session.value = null
    profile.value = undefined
    unverifiedAgencies.value = []
  }

  return { busy, signOutFailed, session, profile, unverifiedAgencies, refreshProfile, refresh, signIn, signOut }
}

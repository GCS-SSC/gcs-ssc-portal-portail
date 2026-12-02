import { z } from 'zod'
import { adminProfile } from '~/domain/production'

const sessionSchema = z.object({
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
}).nullable()

export function isProductionAdmin() {
  return useRuntimeConfig().public.production === true
}

export function adminInput(event: Event) {
  return event instanceof CustomEvent && typeof event.detail === 'string' ? event.detail : ''
}

export async function adminRequest<T>(path: string, schema: z.ZodType<T>, options?: {
  method: 'POST' | 'PUT' | 'DELETE'
  body: Record<string, unknown>
}): Promise<T> {
  return schema.parse(await $fetch<unknown>(path, { ...options, retry: 0, cache: 'no-store' }))
}

export function adminFailure(error: unknown) {
  const status = z.object({ statusCode: z.number() }).safeParse(error)
  switch (status.data?.statusCode) {
    case 400: case 422: return 'invalid'
    case 401: return 'expired'
    case 403: return 'forbidden'
    case 404: return 'missing'
    case 409: return 'conflict'
    default: return 'unavailable'
  }
}

export function useAdminProduction() {
  const session = useState<z.infer<typeof sessionSchema> | undefined>('admin-production-session', () => undefined)

  const profile = useState<z.infer<typeof adminProfile> | undefined>('admin-production-profile', () => undefined)

  async function refreshProfile() {
    profile.value = await adminRequest('/api/access/me', adminProfile)
    return profile.value
  }

  async function refresh() {
    session.value = await adminRequest('/api/auth/get-session', sessionSchema)
    if (session.value) await refreshProfile()
    else profile.value = undefined
    return session.value
  }

  async function signIn(email: string, password: string) {
    await $fetch('/api/auth/sign-in/email', {
      method: 'POST', body: { email, password, rememberMe: false }, retry: 0,
    })
    return refresh()
  }

  async function signOut() {
    await $fetch('/api/auth/sign-out', { method: 'POST', retry: 0 })
    session.value = null
    profile.value = undefined
  }

  return { session, profile, refreshProfile, refresh, signIn, signOut }
}

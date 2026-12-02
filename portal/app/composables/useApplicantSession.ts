import { z } from 'zod'

const sessionSchema = z.object({
  user: z.object({ id: z.string(), name: z.string(), email: z.email() })
}).nullable()

export function useApplicantSession() {
  const session = useState<z.infer<typeof sessionSchema>>('applicant-session', () => null)
  const status = useState<'loading' | 'ready' | 'error'>('applicant-session-status', () => 'loading')

  async function refresh() {
    status.value = 'loading'
    try {
      session.value = sessionSchema.parse(await $fetch<unknown>('/api/auth/get-session') ?? null)
      status.value = 'ready'
    } catch {
      session.value = null
      status.value = 'error'
    }
  }

  async function signOut() {
    await $fetch('/api/auth/sign-out', { method: 'POST', body: {} })
    session.value = null
    status.value = 'ready'
  }

  return { user: computed(() => session.value?.user), status, refresh, signOut }
}

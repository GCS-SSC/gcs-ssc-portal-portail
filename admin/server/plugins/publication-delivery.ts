import { retryPendingPublications } from '../domain/authoring'

export default defineNitroPlugin((nitro) => {
  if (!process.env.ADMIN_DATABASE_URL || !process.env.ADMIN_PORTAL_DATABASE_URL) return

  let running = false
  async function retry() {
    if (running) return
    running = true
    try {
      await retryPendingPublications()
    } catch {
      console.warn('Publication delivery could not check pending jobs.')
    } finally {
      running = false
    }
  }

  const timer = setInterval(() => void retry(), 5_000)
  timer.unref()
  nitro.hooks.hookOnce('close', () => clearInterval(timer))
})

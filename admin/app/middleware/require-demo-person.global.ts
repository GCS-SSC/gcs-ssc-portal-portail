import { getAdminActorId } from '../composables/useAdminTenancy'
import { localePathFor } from '../locales/common'

export default defineNuxtRouteMiddleware(to => {
  if (isProductionAdmin()) return
  if (to.path === '/' || getAdminActorId()) return
  return navigateTo(localePathFor('/', to.query.lang === 'fr' ? 'fr' : 'en'), { replace: true })
})

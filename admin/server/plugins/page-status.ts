import { isUnavailableFormsRoute } from '../../shared/form-navigation'
import { getQuery, getRequestURL, setResponseStatus } from 'h3'
import { defineNitroPlugin } from 'nitropack/runtime'
import { canonicalPagePath, isCanonicalPageSection } from '../../../shared/page-locales'

export default defineNitroPlugin(nitro => {
  nitro.hooks.hook('render:html', (_html, { event }) => {
    const { pathname } = getRequestURL(event)
    if (isUnavailableFormsRoute(canonicalPagePath(pathname), getQuery(event)) || pathname.startsWith('/v1/') || (/^\/(en|fr)\//.test(pathname) && !isCanonicalPageSection(canonicalPagePath(pathname))))
      setResponseStatus(event, 404)
  })
})

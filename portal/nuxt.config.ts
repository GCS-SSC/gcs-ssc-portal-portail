import { bilingualPages } from '../shared/page-locales'
import seedLogin from '../scripts/dev-login'

export default defineNuxtConfig({
  compatibilityDate: '2026-09-19',
  ssr: false,
  hooks: { 'pages:extend': bilingualPages },
  routeRules: { '/': { redirect: '/en' } },
  devtools: { enabled: false },
  vite: {
    server: { allowedHosts: true },
    optimizeDeps: { include: ['@gcds-core/components/dist/components/index.js', 'sqids', 'zod'] },
  },
  components: [{ path: '~/components' }, { path: '~~/../shared/components', pathPrefix: false }],
  css: ['@gcds-core/components/dist/gcds/gcds.css', '~/assets/css/main.css', '~/assets/css/funding.css'],
  vue: { compilerOptions: { isCustomElement: tag => tag.startsWith('gcds-') } },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/images/gcs-ssc-portal-logo.svg' }]
    }
  },
  nitro: {
    apiBaseURL: '/',
    esbuild: { options: { target: 'node24' } },
    experimental: { asyncContext: true },
    devHandlers: [{ route: '/v1/__dev/seed-login', handler: seedLogin }],
  },
  typescript: { strict: true }
})

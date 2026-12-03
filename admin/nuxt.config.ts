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
  css: ['~/assets/css/gcds.css', '~/assets/css/main.css'],
  vue: { compilerOptions: { isCustomElement: tag => tag.startsWith('gcds-') } },
  app: {
    head: {
      title: 'GCS–SSC | Administration',
      htmlAttrs: { lang: 'en' },
      meta: [{ name: 'description', content: 'GCS–SSC Administration.' }]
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

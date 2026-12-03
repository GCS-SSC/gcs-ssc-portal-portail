export default defineNuxtConfig({
  compatibilityDate: '2026-09-19',
  ssr: false,
  devtools: { enabled: false },
  vite: { server: { allowedHosts: true } },
  components: [{ path: '~/components' }, { path: '~~/../shared/components', pathPrefix: false }],
  css: ['@gcds-core/components/dist/gcds/gcds.css', '~/assets/css/main.css', '~/assets/css/funding.css'],
  vue: { compilerOptions: { isCustomElement: tag => tag.startsWith('gcds-') } },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/images/gcs-ssc-portal-logo.svg' }]
    }
  },
  nitro: { experimental: { asyncContext: true } },
  typescript: { strict: true }
})

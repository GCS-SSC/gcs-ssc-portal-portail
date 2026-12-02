
export default defineNuxtConfig({
  compatibilityDate: '2026-09-19',
  ssr: false,
  devtools: { enabled: false },
  vite: { server: { allowedHosts: true } },
  components: [{ path: '~/components' }, { path: '~~/../shared/components', pathPrefix: false }],
  css: ['~/assets/css/gcds.css', '~/assets/css/main.css'],
  vue: { compilerOptions: { isCustomElement: tag => tag.startsWith('gcds-') } },
  app: {
    head: {
      title: 'GCS–SSC | Administration',
      htmlAttrs: { lang: 'en' },
      meta: [{ name: 'description', content: 'Fictional, locally saved GCS–SSC Administration demonstration.' }]
    }
  },
  nitro: {
    prerender: {
      routes: [
        '/workspace', '/access', '/portal-setup', '/funding', '/preview/journey',
        '/forms', '/forms/form-activity-update', '/forms/form-financial-outlook', '/forms/form-community-access',
        '/forms/form-extension-activity', '/forms/form-extension-application',
        '/organizations', '/organizations/portal-org-maple', '/organizations/portal-org-north', '/organizations/portal-org-harbour'
      ]
    }
  },
  typescript: { strict: true }
})

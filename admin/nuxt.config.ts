import { encodeRecordPath } from '@gcs-ssc-portal-portail/record-ids'
const production = process.env.GCS_PORTAL_MODE === 'production'

export default defineNuxtConfig({
  serverDir: production ? 'server' : 'server-demo',
  runtimeConfig: { public: { production } },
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
      meta: [{ name: 'description', content: production ? 'GCS–SSC Administration.' : 'Fictional, locally saved GCS–SSC Administration demonstration.' }]
    }
  },
  nitro: production ? { output: { dir: '.output-server' } } : {
    prerender: {
      routes: [
        '/workspace', '/access', '/portal-setup', '/funding',
        '/forms', '/forms/1001', '/forms/1002', '/forms/1003',
        '/forms/1004', '/forms/1005',
        '/organizations', '/organizations/901', '/organizations/902', '/organizations/903'
      ].map(encodeRecordPath)
    }
  },
  typescript: { strict: true }
})

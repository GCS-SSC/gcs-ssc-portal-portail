import { createSeedState } from './app/domain/fixtures'

const seeded = createSeedState()

export default defineNuxtConfig({
  compatibilityDate: '2026-09-19',
  ssr: false,
  devtools: { enabled: false },
  css: ['@gcds-core/components/dist/gcds/gcds.css', '~/assets/css/main.css'],
  vue: { compilerOptions: { isCustomElement: tag => tag.startsWith('gcds-') } },
  app: {
    head: {
      title: 'GCS–SSC | Portal',
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/images/gcs-ssc-portal-logo.svg' }],
      meta: [{ name: 'description', content: 'Fictional, locally saved GCS–SSC grants and contributions Portal demonstration.' }]
    }
  },
  nitro: {
    prerender: {
      routes: [
        '/home', '/agreements', '/funding', '/organizations', '/organizations/new', '/register',
        ...seeded.agreements.map(record => `/agreements/${record.id}`),
        ...seeded.opportunities.map(record => `/funding/${record.id}`),
        ...seeded.bundles.map(record => `/submissions/${record.id}`),
        ...seeded.organizations.map(record => `/organizations/${record.id}/settings`),
        ...seeded.invitations.map(record => `/invitations/${record.id}`)
      ]
    }
  },
  typescript: { strict: true }
})


import { fundingOpportunities } from './app/fixtures/funding'
import { agreements } from './app/fixtures/agreements'
import { designedAgreementFormId, designedAgreementId } from './app/fixtures/designed-forms'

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
  nitro: { prerender: { routes: ['/home', '/agreements', '/notifications', '/preview/journey', '/funding', '/funding/applications', `/agreements/${designedAgreementId}/forms/${designedAgreementFormId}`, ...fundingOpportunities.flatMap(item => [`/funding/${item.id}`, `/funding/${item.id}/apply`]), ...agreements.flatMap(record => [`/agreements/${record.id}`, `/agreements/${record.id}/claims`, `/agreements/${record.id}/forecasts`])] } },
  typescript: { strict: true }
})

<script setup lang="ts">
import { canonicalPagePath } from '../../../shared/page-locales'
import { financialAgreementBreadcrumb, recordPath } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'
import { applicantOrganizations, organizationsApi, organizationsSchema, peopleSection } from '~/domain/applicant-organization'
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'

const route = useRoute()
const router = useRouter()
const { locale, alternate, portalPath: localizedPath, t } = usePortalLocale()
function portalPath(path: string, query: Record<string, string> = {}) {
  const organization = readRouteId('organization', route.query.organization)
  return localizedPath(path, path !== '/' && path !== '/home' && typeof organization === 'string' ? { organization, ...query } : query)
}
const session = useApplicantSession()
const organizations = useApplicantResource(() => session.user.value ? organizationsApi : undefined, organizationsSchema)
provide(applicantOrganizations, organizations)
const owner = computed(() => {
  const id = readRouteId('organization', route.query.organization)
  return (id === undefined ? organizations.data.value?.[0] : organizations.data.value?.find(item => item.id === id))?.role === 'owner'
})
const peopleLinks = computed(() => [
  { section: 'profile', label: t('Profile', 'Profil') },
  { section: 'people', label: t('People', 'Personnes') },
  ...(owner.value ? [
    { section: 'invitations', label: t('Invitations', 'Invitations') },
    { section: 'transfer', label: t('Transfer ownership', 'Transférer la propriété') },
  ] : []),
  { section: 'register', label: t('Create an organization', 'Créer une organisation') },
].map(item => ({ ...item, to: portalPath('/people-and-profile', item.section === 'profile' ? {} : { section: item.section }) })))
const signOutFailed = ref(false)
onMounted(session.refresh)
const main = useTemplateRef<{ focus: () => void }>('main')
const isLogin = computed(() => !session.user.value)
const signedInHome = computed(() => isLogin.value ? '/' : '/home')
const copy = computed(() => locale.value === 'fr' ? {
  portal: 'Portail GCS–SSC',
  home: 'Accueil',
  funding: 'Financement',
  fundingMenu: 'Sous-menu Financement',
  fundingOpportunities: 'Occasions de financement',
  fundingApplications: 'Vos demandes',
  agreements: 'Ententes',
  yourAgreements: 'Vos ententes',
  peopleMenu: 'Sous-menu Profil',
  profile: 'Profil',
  signIn: 'Se connecter',
  signOut: 'Se déconnecter'
} : {
  portal: 'GCS–SSC portal',
  home: 'Home',
  funding: 'Funding',
  fundingMenu: 'Funding submenu',
  fundingOpportunities: 'Funding opportunities',
  fundingApplications: 'Your applications',
  agreements: 'Agreements',
  yourAgreements: 'Your agreements',
  peopleMenu: 'Profile submenu',
  profile: 'Profile',
  signIn: 'Sign in',
  signOut: 'Sign out'
})
const navigation = computed(() => [
  { name: 'home', path: '/home', label: copy.value.home },
  { name: 'notifications', path: '/notifications', label: 'Notifications' },
  { name: 'funding', path: '/funding', label: copy.value.funding },
  { name: 'people-and-profile', path: '/people-and-profile', label: copy.value.profile }
])
const pageName = computed(() => String(route.name).replace(/___fr$/, ''))
const currentPath = computed(() => canonicalPagePath(route.path))
const isDirectory = computed(() => pageName.value === 'home')
const agreementWorkspace = computed(() => ['agreements-id-claims', 'agreements-id-forecasts', 'agreements-id-communications', 'agreements-id-revisions', 'agreements-id-budget-submissions', 'agreements-id-forms-formId', 'agreements-id-form-categories-categoryId'].includes(pageName.value))
const agreementRoute = computed(() => pageName.value === 'agreements-id' || agreementWorkspace.value)
const fundingRoute = computed(() => currentPath.value === '/funding' || currentPath.value.startsWith('/funding/'))
const applicationRoute = computed(() => pageName.value === 'funding-applications' || pageName.value === 'funding-id-apply')
const financialAgreement = shallowRef<ApplicantPublication>()
provide(financialAgreementBreadcrumb, financialAgreement)
const breadcrumbs = computed(() => {
  if (isLogin.value) return []
  if (!agreementRoute.value && pageName.value !== 'organization-overview' && pageName.value !== 'agreements' && pageName.value !== 'notifications' && pageName.value !== 'people-and-profile' && !fundingRoute.value) return []
  const items = [{ label: copy.value.home, to: portalPath('/home') }]
  if (agreementRoute.value) items.push({ label: copy.value.agreements, to: portalPath('/agreements') })
  const parent = financialAgreement.value
  if (['agreements-id-claims', 'agreements-id-forecasts'].includes(pageName.value) && route.query.draft && parent
    && parent.link.contextId === readRouteId('agreement', route.params.id)) {
    items.push({
      label: parent.context.title[locale.value],
      to: localizedPath(recordPath(parent), { organization: parent.link.organizationId, agency: parent.agencyId }),
    })
  }
  if (pageName.value === 'funding-id' || pageName.value === 'funding-id-apply') items.push({ label: copy.value.fundingOpportunities, to: portalPath('/funding') })
  return items
})
const hasBreadcrumbs = computed(() => breadcrumbs.value.length > 0)
const languageHref = computed(() => router.resolve(alternate.value).href)

useHead(() => ({ htmlAttrs: { lang: locale.value } }))
watch([() => route.path, () => route.query.create, () => route.query.mode, () => readRouteId('agreement', route.query.agreement)], async () => {
  await nextTick()
  main.value?.focus()
}, { flush: 'post' })

async function signOut() {
  signOutFailed.value = false
  try {
    await session.signOut()
    await navigateTo(portalPath('/', { mode: 'signin' }))
  } catch {
    signOutFailed.value = true
  }
}

function follow(event: Event, destination: ReturnType<typeof portalPath>) {
  if (!(event instanceof MouseEvent) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  const link = event.currentTarget instanceof Element ? event.currentTarget : null
  const mobileDrawer = link?.closest('gcds-top-nav')?.shadowRoot?.querySelector('gcds-nav-group.gcds-mobile-nav[open]')
  const menu = mobileDrawer ?? link?.closest('gcds-nav-group[open]')
  if (menu && 'toggleNav' in menu && typeof menu.toggleNav === 'function') void menu.toggleNav()
  void navigateTo(destination)
}

</script>

<template>
  <div class="gc-shell">
    <gcds-header :lang="locale" :lang-href="languageHref" skip-to-href="#main-content">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click.prevent="navigateTo(alternate)" />
      <DemoTopNav slot="menu" :label="copy.portal" :locale="locale"
        :home="router.resolve(portalPath(signedInHome)).href" @home-click="follow($event, portalPath(signedInHome))">
        <template v-if="!isLogin">
          <template v-for="item in isDirectory ? [] : navigation" :key="item.path">
            <gcds-nav-group v-if="item.name === 'funding'" :menu-label="copy.fundingMenu" :open-trigger="item.label" :lang="locale">
              <gcds-nav-link :href="router.resolve(portalPath('/funding')).href" :current="fundingRoute && !applicationRoute"
                @click="follow($event, portalPath('/funding'))">{{ copy.fundingOpportunities }}</gcds-nav-link>
              <gcds-nav-link :href="router.resolve(portalPath('/funding/applications')).href" :current="applicationRoute"
                @click="follow($event, portalPath('/funding/applications'))">{{ copy.fundingApplications }}</gcds-nav-link>
              <gcds-nav-link :href="router.resolve(portalPath('/agreements')).href" :current="pageName === 'agreements' || agreementRoute"
                @click="follow($event, portalPath('/agreements'))">{{ copy.yourAgreements }}</gcds-nav-link>
            </gcds-nav-group>
            <gcds-nav-group v-else-if="item.name === 'people-and-profile'" :menu-label="copy.peopleMenu" :open-trigger="item.label" :lang="locale">
              <gcds-nav-link v-for="entry in peopleLinks" :key="entry.section" :href="router.resolve(entry.to).href"
                :current="pageName === item.name && !route.hash && peopleSection(route.query.section) === entry.section"
                @click="follow($event, entry.to)">{{ entry.label }}</gcds-nav-link>
            </gcds-nav-group>
            <gcds-nav-link v-else :href="router.resolve(portalPath(item.path)).href"
              :current="pageName === item.name" @click="follow($event, portalPath(item.path))">
              {{ item.label }}
            </gcds-nav-link>
          </template>
          <DemoAccountButton :class="{ 'directory-sign-out': isDirectory }" @activate="signOut">{{ copy.signOut }}</DemoAccountButton>
        </template>
        <DemoAccountButton v-else-if="currentPath === '/' && !route.query.mode && !route.hash"
          :href="router.resolve(portalPath('/', { mode: 'signin' })).href"
          @click="follow($event, portalPath('/', { mode: 'signin' }))">{{ copy.signIn }}</DemoAccountButton>
        <DemoAccountButton v-else href="#main-content">{{ copy.signIn }}</DemoAccountButton>
      </DemoTopNav>
      <DemoBreadcrumbs
        v-show="hasBreadcrumbs"
        slot="breadcrumb"
        :lang="locale"
        :items="breadcrumbs"
      />
    </gcds-header>

    <DemoMain ref="main" :with-breadcrumbs="hasBreadcrumbs">
      <gcds-error-message v-if="signOutFailed" message-id="applicant-sign-out-error" role="alert">
        {{ locale === 'fr' ? 'La déconnexion a échoué. Réessayez.' : 'Sign-out failed. Try again.' }}
      </gcds-error-message>
      <slot />
    </DemoMain>

    <gcds-footer :lang="locale" display="compact" />
  </div>
</template>

<style scoped>
@media (width >= 48em) {
  gcds-button.directory-sign-out { margin-block-end: var(--gcds-spacing-100); }
}
</style>

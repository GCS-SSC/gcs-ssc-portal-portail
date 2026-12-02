<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { agreements } from '~/fixtures/agreements'

const route = useRoute()
const router = useRouter()
const { locale, alternate, portalPath: localizedPath } = usePortalLocale()
const { resetDemo } = usePortalDemo()
const { resetPermissions } = usePortalPeoplePreview()
const { pending, resetNotifications } = usePortalNotifications()
const production = usePortalProduction()
function portalPath(path: string) {
  const organization = readRouteId('organization', route.query.organization)
  return localizedPath(path, production && path !== '/' && typeof organization === 'string' ? { organization } : {})
}
const fundingDemo = production ? undefined : useFundingApplications()
const session = useApplicantSession()
const signOutFailed = ref(false)
if (production) onMounted(session.refresh)
const main = useTemplateRef<{ focus: () => void }>('main')
const resetDialog = useTemplateRef('resetDialog')
const isLogin = computed(() => production ? !session.user.value : route.name === 'index')
const signedInHome = computed(() => isLogin.value ? '/' : '/home')
const copy = computed(() => locale.value === 'fr' ? {
  portal: 'Portail GCS–SSC',
  home: 'Accueil',
  funding: 'Financement',
  fundingMenu: 'Sous-menu Financement',
  fundingOpportunities: 'Occasions de financement',
  fundingApplications: 'Vos demandes',
  agreements: 'Ententes',
  people: 'Personnes et profil',
  signIn: 'Se connecter',
  signOut: 'Se déconnecter',
  demo: 'Démo UX · Données fictives',
  demoHint: 'La connexion est simulée. La session prend fin lorsque vous rechargez la page.',
  reset: 'Réinitialiser la démo',
  resetTitle: 'Réinitialiser cette démo?',
  resetHint: 'La personne actuelle sera déconnectée, l’identifiant par défaut sera rétabli et les changements apportés aux demandes seront effacés.',
  cancel: 'Annuler'
} : {
  portal: 'GCS–SSC portal',
  home: 'Home',
  funding: 'Funding',
  fundingMenu: 'Funding submenu',
  fundingOpportunities: 'Funding opportunities',
  fundingApplications: 'Your applications',
  agreements: 'Agreements',
  people: 'People and profile',
  signIn: 'Sign in',
  signOut: 'Sign out',
  demo: 'UX demo · Fictional data',
  demoHint: 'Sign-in is simulated. This session ends when you reload.',
  reset: 'Reset demo',
  resetTitle: 'Reset this demo?',
  resetHint: 'This signs out the current person, restores the default demo alias and clears changes to funding applications.',
  cancel: 'Cancel'
})
const navigation = computed(() => [
  { name: 'home', path: '/home', label: copy.value.home },
  { name: 'agreements', path: '/agreements', label: copy.value.agreements },
  { name: 'funding', path: '/funding', label: copy.value.funding },
  { name: 'notifications', path: '/notifications', label: 'Notifications' },
  { name: 'people-and-profile', path: '/people-and-profile', label: copy.value.people }
])
const agreementWorkspace = computed(() => ['agreements-id-claims', 'agreements-id-forecasts', 'agreements-id-forms-formId'].includes(String(route.name)))
const agreementRoute = computed(() => route.name === 'agreements-id' || agreementWorkspace.value)
const fundingRoute = computed(() => route.path === '/funding' || route.path.startsWith('/funding/'))
const applicationRoute = computed(() => route.name === 'funding-applications' || route.name === 'funding-id-apply')
const breadcrumbs = computed(() => {
  if (production && isLogin.value) return []
  if (!agreementRoute.value && route.name !== 'agreements' && route.name !== 'notifications' && route.name !== 'people-and-profile' && !fundingRoute.value) return []
  const items = [{ label: copy.value.home, to: portalPath('/home') }]
  if (agreementRoute.value) items.push({ label: copy.value.agreements, to: portalPath('/agreements') })
  const agreement = production ? undefined : agreements.find(item => item.id === readRouteId('agreement', route.params.id))
  if (agreementWorkspace.value && agreement) {
    items.push({ label: agreement.title[locale.value], to: portalPath(`/agreements/${agreement.id}`) })
  }
  return items
})
const hasBreadcrumbs = computed(() => breadcrumbs.value.length > 0)
const languageHref = computed(() => router.resolve(alternate.value).href)

useHead(() => ({ htmlAttrs: { lang: locale.value } }))
watch([() => route.path, () => readRouteId('agreement', route.query.agreement)], async () => {
  await nextTick()
  main.value?.focus()
}, { flush: 'post' })

async function signOut() {
  signOutFailed.value = false
  try {
    if (production) await session.signOut()
    await navigateTo(portalPath('/'))
  } catch {
    signOutFailed.value = true
  }
}

function follow(event: Event, destination: ReturnType<typeof portalPath>) {
  if (!(event instanceof MouseEvent) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void navigateTo(destination)
}

async function confirmReset() {
  resetDialog.value?.close()
  resetDemo()
  resetNotifications()
  resetPermissions()
  fundingDemo?.resetApplications()
  if (isLogin.value) {
    await nextTick()
    main.value?.focus()
  } else {
    await navigateTo(portalPath('/'))
  }
}
</script>

<template>
  <div class="gc-shell">
    <gcds-header :lang="locale" :lang-href="languageHref" skip-to-href="#main-content">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click.prevent="navigateTo(alternate)" />
      <DemoTopNav slot="menu" :label="copy.portal" :locale="locale"
        :home="router.resolve(portalPath(signedInHome)).href" @home-click="follow($event, portalPath(signedInHome))">
        <template v-if="!isLogin">
          <template v-for="item in navigation" :key="item.path">
            <gcds-nav-group v-if="item.name === 'funding' && !production" :menu-label="copy.fundingMenu" :open-trigger="item.label" :lang="locale">
              <gcds-nav-link :href="router.resolve(portalPath('/funding')).href" :current="fundingRoute && !applicationRoute" @click="follow($event, portalPath('/funding'))">{{ copy.fundingOpportunities }}</gcds-nav-link>
              <gcds-nav-link :href="router.resolve(portalPath('/funding/applications')).href" :current="applicationRoute" @click="follow($event, portalPath('/funding/applications'))">{{ copy.fundingApplications }}</gcds-nav-link>
            </gcds-nav-group>
            <gcds-nav-link v-else :href="router.resolve(portalPath(item.path)).href" :current="route.name === item.name || (item.name === 'agreements' && agreementRoute)" @click="follow($event, portalPath(item.path))">
              {{ item.label }}
              <template v-if="!production && item.name === 'notifications' && pending.length">
                <span class="notification-badge" aria-hidden="true">{{ pending.length }}</span>
                <span class="notification-sr-only"> {{ pending.length }} {{ locale === 'fr' ? 'en attente' : 'pending' }}</span>
              </template>
            </gcds-nav-link>
          </template>
          <DemoAccountButton @activate="signOut">{{ copy.signOut }}</DemoAccountButton>
        </template>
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

    <aside v-if="!production" class="demo-strip" :aria-label="copy.demo">
      <gcds-container layout="page">
        <div class="demo-strip-inner">
          <p><strong>{{ copy.demo }}</strong><br>{{ copy.demoHint }}</p>
          <gcds-button size="small" button-role="secondary" @gcdsClick="resetDialog?.showModal()">{{ copy.reset }}</gcds-button>
        </div>
      </gcds-container>
    </aside>
    <gcds-footer :lang="locale" display="compact" />
    <PortalPreviewSwitcher v-if="!production" />

    <dialog v-if="!production" ref="resetDialog" aria-labelledby="reset-title">
      <gcds-heading id="reset-title" tag="h2">{{ copy.resetTitle }}</gcds-heading>
      <gcds-text>{{ copy.resetHint }}</gcds-text>
      <div class="reset-actions">
        <gcds-button button-role="secondary" @gcdsClick="resetDialog?.close()">{{ copy.cancel }}</gcds-button>
        <gcds-button button-role="danger" @gcdsClick="confirmReset">{{ copy.reset }}</gcds-button>
      </div>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'

const route = useRoute()
const router = useRouter()
const { locale, alternate, portalPath: localizedPath } = usePortalLocale()
function portalPath(path: string) {
  const organization = readRouteId('organization', route.query.organization)
  return localizedPath(path, path !== '/' && typeof organization === 'string' ? { organization } : {})
}
const session = useApplicantSession()
const signOutFailed = ref(false)
onMounted(session.refresh)
const main = useTemplateRef<{ focus: () => void }>('main')
const isLogin = computed(() => !session.user.value)
const signedInHome = computed(() => isLogin.value ? '/' : '/home')
const copy = computed(() => locale.value === 'fr' ? {
  portal: 'Portail GCS–SSC',
  home: 'Accueil',
  funding: 'Financement',
  agreements: 'Ententes',
  people: 'Personnes et profil',
  signIn: 'Se connecter',
  signOut: 'Se déconnecter'
} : {
  portal: 'GCS–SSC portal',
  home: 'Home',
  funding: 'Funding',
  agreements: 'Agreements',
  people: 'People and profile',
  signIn: 'Sign in',
  signOut: 'Sign out'
})
const navigation = computed(() => [
  { name: 'home', path: '/home', label: copy.value.home },
  { name: 'agreements', path: '/agreements', label: copy.value.agreements },
  { name: 'funding', path: '/funding', label: copy.value.funding },
  { name: 'notifications', path: '/notifications', label: 'Notifications' },
  { name: 'people-and-profile', path: '/people-and-profile', label: copy.value.people }
])
const agreementWorkspace = computed(() => ['agreements-id-claims', 'agreements-id-forecasts', 'agreements-id-forms-formId', 'agreements-id-form-categories-categoryId'].includes(String(route.name)))
const agreementRoute = computed(() => route.name === 'agreements-id' || agreementWorkspace.value)
const fundingRoute = computed(() => route.path === '/funding' || route.path.startsWith('/funding/'))
const breadcrumbs = computed(() => {
  if (isLogin.value) return []
  if (!agreementRoute.value && route.name !== 'agreements' && route.name !== 'notifications' && route.name !== 'people-and-profile' && !fundingRoute.value) return []
  const items = [{ label: copy.value.home, to: portalPath('/home') }]
  if (agreementRoute.value) items.push({ label: copy.value.agreements, to: portalPath('/agreements') })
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
    await session.signOut()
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

</script>

<template>
  <div class="gc-shell">
    <gcds-header :lang="locale" :lang-href="languageHref" skip-to-href="#main-content">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click.prevent="navigateTo(alternate)" />
      <DemoTopNav slot="menu" :label="copy.portal" :locale="locale"
        :home="router.resolve(portalPath(signedInHome)).href" @home-click="follow($event, portalPath(signedInHome))">
        <template v-if="!isLogin">
          <gcds-nav-link v-for="item in navigation" :key="item.path" :href="router.resolve(portalPath(item.path)).href"
            :current="route.name === item.name || (item.name === 'agreements' && agreementRoute)" @click="follow($event, portalPath(item.path))">
            {{ item.label }}
          </gcds-nav-link>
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

    <gcds-footer :lang="locale" display="compact" />
  </div>
</template>

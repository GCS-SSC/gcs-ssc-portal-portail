<script setup lang="ts">
import { agreements } from '~/fixtures/agreements'

const route = useRoute()
const router = useRouter()
const { locale, alternate, portalPath } = usePortalLocale()
const { resetDemo } = usePortalDemo()
const { resetPermissions } = usePortalPeoplePreview()
const { pending, resetNotifications } = usePortalNotifications()
const main = useTemplateRef('main')
const resetDialog = useTemplateRef('resetDialog')
const isLogin = computed(() => route.name === 'index')
const copy = computed(() => locale.value === 'fr' ? {
  portal: 'Portail GCS–SSC',
  home: 'Accueil',
  agreements: 'Ententes',
  people: 'Personnes et profil',
  signIn: 'Se connecter',
  signOut: 'Se déconnecter',
  demo: 'Démo UX · Données fictives',
  demoHint: 'La connexion est simulée. La session prend fin lorsque vous rechargez la page.',
  reset: 'Réinitialiser la démo',
  resetTitle: 'Réinitialiser cette démo?',
  resetHint: 'La personne actuelle sera déconnectée et l’identifiant de démo par défaut sera rétabli.',
  cancel: 'Annuler'
} : {
  portal: 'GCS–SSC portal',
  home: 'Home',
  agreements: 'Agreements',
  people: 'People and profile',
  signIn: 'Sign in',
  signOut: 'Sign out',
  demo: 'UX demo · Fictional data',
  demoHint: 'Sign-in is simulated. This session ends when you reload.',
  reset: 'Reset demo',
  resetTitle: 'Reset this demo?',
  resetHint: 'This signs out the current person and restores the default demo alias.',
  cancel: 'Cancel'
})
const navigation = computed(() => [
  { name: 'home', path: '/home', label: copy.value.home },
  { name: 'agreements', path: '/agreements', label: copy.value.agreements },
  { name: 'notifications', path: '/notifications', label: 'Notifications' },
  { name: 'people-and-profile', path: '/people-and-profile', label: copy.value.people }
])
const agreementWorkspace = computed(() => ['agreements-id-claims', 'agreements-id-forecasts'].includes(String(route.name)))
const agreementRoute = computed(() => route.name === 'agreements-id' || agreementWorkspace.value)
const breadcrumbs = computed(() => {
  if (!agreementRoute.value && route.name !== 'agreements' && route.name !== 'notifications' && route.name !== 'people-and-profile' && route.name !== 'funding') return []
  const items = [{ label: copy.value.home, to: portalPath('/home') }]
  if (agreementRoute.value) items.push({ label: copy.value.agreements, to: portalPath('/agreements') })
  const agreement = agreements.find(item => item.id === route.params.id)
  if (agreementWorkspace.value && agreement) {
    items.push({ label: agreement.title[locale.value], to: portalPath(`/agreements/${agreement.id}`) })
  }
  return items
})
const hasBreadcrumbs = computed(() => breadcrumbs.value.length > 0)
const languageHref = computed(() => router.resolve(alternate.value).href)

useHead(() => ({ htmlAttrs: { lang: locale.value } }))
watch([() => route.path, () => route.query.agreement], async () => {
  await nextTick()
  main.value?.focus()
}, { flush: 'post' })

function follow(event: MouseEvent, destination: ReturnType<typeof portalPath>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void navigateTo(destination)
}

async function confirmReset() {
  resetDialog.value?.close()
  resetDemo()
  resetNotifications()
  resetPermissions()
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
      <gcds-top-nav slot="menu" :label="copy.portal" alignment="end" :lang="locale">
        <gcds-nav-link slot="home" :href="router.resolve(portalPath(isLogin ? '/' : '/home')).href" @click="follow($event, portalPath(isLogin ? '/' : '/home'))">
          {{ copy.portal }}
        </gcds-nav-link>
        <template v-if="!isLogin">
          <gcds-nav-link v-for="item in navigation" :key="item.path" :href="router.resolve(portalPath(item.path)).href" :current="route.name === item.name || (item.name === 'agreements' && agreementRoute)" @click="follow($event, portalPath(item.path))">
            {{ item.label }}
            <template v-if="item.name === 'notifications' && pending.length">
              <span class="notification-badge" aria-hidden="true">{{ pending.length }}</span>
              <span class="notification-sr-only"> {{ pending.length }} {{ locale === 'fr' ? 'en attente' : 'pending' }}</span>
            </template>
          </gcds-nav-link>
          <gcds-button size="small" class="gc-nav-account gc-nav-signout" @gcdsClick="navigateTo(portalPath('/'))">{{ copy.signOut }}</gcds-button>
        </template>
        <gcds-button v-else type="link" size="small" class="gc-nav-account" href="#main-content">{{ copy.signIn }}</gcds-button>
      </gcds-top-nav>
      <PortalBreadcrumbs
        v-show="hasBreadcrumbs"
        slot="breadcrumb"
        :lang="locale"
        :items="breadcrumbs"
      />
    </gcds-header>

    <div class="gc-main" :class="{ 'gc-main-with-breadcrumbs': hasBreadcrumbs }">
      <gcds-container layout="page">
        <main id="main-content" ref="main" tabindex="-1">
          <slot />
        </main>
      </gcds-container>
    </div>

    <aside class="demo-strip" :aria-label="copy.demo">
      <gcds-container layout="page">
        <div class="demo-strip-inner">
          <p><strong>{{ copy.demo }}</strong><br>{{ copy.demoHint }}</p>
          <gcds-button size="small" button-role="secondary" @gcdsClick="resetDialog?.showModal()">{{ copy.reset }}</gcds-button>
        </div>
      </gcds-container>
    </aside>
    <gcds-footer :lang="locale" display="compact" />
    <PortalPreviewSwitcher />

    <dialog ref="resetDialog" aria-labelledby="reset-title">
      <gcds-heading id="reset-title" tag="h2">{{ copy.resetTitle }}</gcds-heading>
      <gcds-text>{{ copy.resetHint }}</gcds-text>
      <div class="reset-actions">
        <gcds-button button-role="secondary" @gcdsClick="resetDialog?.close()">{{ copy.cancel }}</gcds-button>
        <gcds-button button-role="danger" @gcdsClick="confirmReset">{{ copy.reset }}</gcds-button>
      </div>
    </dialog>
  </div>
</template>

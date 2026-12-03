<script setup lang="ts">
import { productionCopy } from '~/locales/production'

const { locale, localePath, setLocale, t } = useLocale()
const router = useRouter()
const route = router.currentRoute
const auth = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const login = computed(() => route.value.path === '/')
const home = computed(() => localePath(login.value ? '/' : '/workspace'))
const languageHref = computed(() => localePath(route.value.fullPath, locale.value === 'en' ? 'fr' : 'en'))
const signOutFailed = ref(false)
const loading = ref(false)
const loadFailed = ref(false)

useHead({ htmlAttrs: { lang: locale } })

const navigation = [
  { path: '/workspace', label: 'workspace' },
  { path: '/access-log', label: 'accessLog' },
  { path: '/audit', label: 'audit' },
  { path: '/access', label: 'access' },
  { path: '/funding', label: 'funding' },
  { path: '/organizations', label: 'organizations' },
  { path: '/forms', label: 'forms' },
] as const
const visibleNavigation = computed(() => navigation.filter(item => !['/access', '/audit', '/access-log'].includes(item.path) || auth.profile.value?.isRoot))
function destination(path: string) {
  const agency = route.value.query.agency
  return localePath(typeof agency === 'string' && !['/access', '/audit', '/access-log'].includes(path) && path !== '/workspace' ? `${path}?agency=${encodeURIComponent(agency)}` : path)
}

function focusMain() { document.getElementById('main-content')?.focus({ preventScroll: true }) }
function primaryClick(event: Event) {
  return event instanceof MouseEvent && !event.defaultPrevented && event.button === 0
    && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
}
function navigateHeader(event: Event, destination: string) {
  if (!primaryClick(event)) return
  event.preventDefault()
  if (destination === route.value.fullPath) focusMain()
  else void router.push(destination)
}
function changeLanguage(event: Event) {
  if (!primaryClick(event)) return
  event.preventDefault()
  void setLocale(locale.value === 'en' ? 'fr' : 'en')
}
async function refresh() {
  if (loading.value) return
  loading.value = true
  loadFailed.value = false
  try {
    const session = await auth.refresh()
    if (!session && !login.value) await router.replace(localePath('/'))
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}
async function leave() {
  if (loading.value) return
  signOutFailed.value = false
  loading.value = true
  try {
    if (!login.value && await router.replace(localePath('/'))) return
    await auth.signOut()
  } catch {
    signOutFailed.value = true
  } finally {
    loading.value = false
  }
}
watch(() => route.value.path, async () => {
  if (!login.value && !auth.profile.value) await refresh()
  await nextTick()
  focusMain()
  window.scrollTo(0, 0)
})
onMounted(() => { if (!login.value) void refresh() })
</script>

<template>
  <div class="admin-shell production-admin" :lang="locale">
    <gcds-header :lang="locale" :lang-href="languageHref" skip-to-href="#main-content">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click="changeLanguage" />
      <DemoTopNav slot="menu" :locale="locale" :label="t('administration')" :home="home"
        @home-click="navigateHeader($event, home)">
        <template v-if="auth.profile.value && !login">
          <gcds-nav-link v-for="item in visibleNavigation" :key="item.path" :href="destination(item.path)"
            :current="route.path === item.path || route.path.startsWith(item.path + '/')"
            @click="navigateHeader($event, destination(item.path))">{{ t(item.label) }}</gcds-nav-link>
          <DemoAccountButton :lang="locale" @activate="leave">{{ t('signOut') }}</DemoAccountButton>
        </template>
        <DemoAccountButton v-else-if="login" :lang="locale" href="#main-content">{{ t('signIn') }}</DemoAccountButton>
      </DemoTopNav>
    </gcds-header>
    <DemoMain>
      <div v-if="signOutFailed">
        <p role="alert">{{ copy.signOutFailed }}</p>
        <gcds-button :lang="locale" @gcdsClick="leave">{{ t('signOut') }}</gcds-button>
      </div>
      <slot v-if="login || auth.profile.value" />
      <div v-else-if="loadFailed">
        <p role="alert">{{ copy.loadFailed }}</p>
        <gcds-button :lang="locale" @gcdsClick="refresh">{{ copy.retry }}</gcds-button>
      </div>
      <p v-else role="status">{{ copy.loading }}</p>
    </DemoMain>
    <gcds-footer :lang="locale" display="compact" />
  </div>
</template>

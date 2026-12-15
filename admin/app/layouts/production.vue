<script setup lang="ts">
import { isNavigationFailure, NavigationFailureType } from 'vue-router'
import { canonicalPagePath } from '../../../shared/page-locales'
import { productionCopy } from '~/locales/production'
import type { CommonKey } from '~/locales/common'

const { locale, localePath, browserPath, t } = useLocale()
const router = useRouter()
const route = router.currentRoute
const auth = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const currentPath = computed(() => canonicalPagePath(route.value.path))
const fundingAgency = useFundingAgency()
const login = computed(() => currentPath.value === '/')
const hasAgencySwitch = computed(() => Boolean(fundingAgency.value) && !login.value && currentPath.value !== '/home')
const home = computed(() => localePath(login.value ? '/' : '/home'))
const languageHref = computed(() => browserPath(route.value.fullPath, locale.value === 'en' ? 'fr' : 'en'))
const header = useTemplateRef<HTMLElement>('header')
const { busy: loading, signOutFailed } = auth
const loadFailed = ref(false)

useHead({ htmlAttrs: { lang: locale } })

const navigation = [
  {
    label: 'funding',
    items: [
      { path: '/funding', label: 'funding' },
      { path: '/opportunities', label: 'opportunities' },
    ],
  },
  {
    label: 'configuration',
    items: [{ path: '/configuration/agency', label: 'agency' }],
  },
  {
    label: 'navigation',
    root: true,
    items: [
      { path: '/access', label: 'access' },
      { path: '/audit', label: 'audit' },
      { path: '/access-log', label: 'accessLog' },
    ],
  },
] as const
function taskLabel(label: CommonKey) {
  if (label === 'funding') return copy.value.fundingCatalogueTitle
  return t(label)
}
const compactNavigation = ref(false)
let navBreakpoint: MediaQueryList | undefined
function updateNavBreakpoint() { compactNavigation.value = navBreakpoint?.matches ?? false }
const visibleNavigation = computed(() => navigation.filter(group => {
  if ('root' in group) return auth.profile.value?.isRoot
  return hasAgencySwitch.value
}))
const fundingBreadcrumbs = useFundingBreadcrumbs()
const breadcrumbs = computed(() => {
  const { fullPath, query } = route.value
  const path = currentPath.value
  if (!auth.profile.value || login.value || path === '/home') return []
  const trail = [{ label: t('home'), to: destination('/home') }]
  const agency = fundingAgency.value
  if (agency && (path !== '/funding' || fundingPage(query) !== 'workspace')) {
    trail.push({ label: copy.value.workspaceTitle, to: localePath('/funding?agency=' + encodeURIComponent(agency.id)) })
  }
  if (path === '/opportunities' && agency && query.opportunity !== undefined) {
    trail[1] = { label: agency.name[locale.value], to: localePath('/funding?agency=' + agency.id) }
    if (fundingBreadcrumbs.value?.path === fullPath) trail.push(...fundingBreadcrumbs.value.items)
    else trail.push({ label: t('opportunities'), to: destination('/opportunities') })
  }
  if (path === '/funding') {
    if (query.record !== undefined) {
      const record = fundingBreadcrumbs.value
      if (record?.path === fullPath) trail.push(...record.items)
      else trail.push({ label: t('funding'), to: destination('/funding') })
    }
  }
  if (path.startsWith('/forms/') && (query.context || query.view === 'other')) {
    const to = router.resolve({
      path: localePath('/forms'),
      query: { view: query.view === 'other' ? 'other' : 'publish', agency: query.agency, context: query.context },
    }).fullPath
    trail.push({ label: t('forms'), to })
  }
  return trail
})
function destination(path: string) {
  return router.resolve({
    path: localePath(path),
    query: {
      agency: path === '/home' ? undefined : route.value.query.agency,
      view: path === '/funding' ? 'catalogue' : undefined,
    },
  }).fullPath
}

function focusMain() { document.getElementById('main-content')?.focus({ preventScroll: true }) }
function primaryClick(event: Event) {
  return event instanceof MouseEvent && !event.defaultPrevented && event.button === 0
    && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
}
function closeNavigation() {
  const menu = header.value?.querySelector('.compact-admin-nav gcds-details')
  if (menu && 'open' in menu) menu.open = false
  const nav = header.value?.querySelector('gcds-top-nav')
  const groups = [
    ...(nav?.querySelectorAll('gcds-nav-group[open]') ?? []),
    ...(nav?.shadowRoot?.querySelectorAll('gcds-nav-group[open]') ?? []),
  ]
  for (const group of groups) {
    if ('open' in group) group.open = false
  }
}

async function navigateHeader(event: Event, destination: string) {
  if (!primaryClick(event)) return
  event.preventDefault()
  if (destination !== route.value.fullPath) {
    const failure = await router.push(destination)
    if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return
  }
  await nextTick()
  closeNavigation()
  focusMain()
  if (compactNavigation.value) window.scrollTo(0, 0)
}
function changeLanguage(event: Event) {
  if (!primaryClick(event)) return
  event.preventDefault()
  void router.replace(languageHref.value)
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
onMounted(() => {
  navBreakpoint = window.matchMedia('(width < 48rem)')
  updateNavBreakpoint()
  navBreakpoint.addEventListener('change', updateNavBreakpoint)
  if (!login.value) void refresh()
})
onBeforeUnmount(() => navBreakpoint?.removeEventListener('change', updateNavBreakpoint))
</script>

<template>
  <div class="admin-shell production-admin" :lang="locale">
    <gcds-header :key="hasAgencySwitch" ref="header" :lang="locale" :lang-href="languageHref" skip-to-href="#main-content">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click="changeLanguage" />
      <div v-if="compactNavigation && auth.profile.value && !login" slot="menu" class="compact-admin-nav">
        <gcds-details :key="route.path" details-title="Menu" :lang="locale">
          <nav :aria-label="t('navigation')">
            <NuxtLink :to="home" @click.capture="navigateHeader($event, home)"
              :aria-current="currentPath === '/home' ? 'page' : undefined">{{ t('home') }}</NuxtLink>
            <NuxtLink v-for="item in visibleNavigation.flatMap(group => [...group.items])" :key="item.path"
              :to="destination(item.path)" @click.capture="navigateHeader($event, destination(item.path))"
              :aria-current="currentPath === item.path || currentPath.startsWith(item.path + '/') ? 'page' : undefined">
              {{ taskLabel(item.label) }}
            </NuxtLink>
            <gcds-button :lang="locale" button-role="secondary" @gcdsClick="leave">{{ t('signOut') }}</gcds-button>
          </nav>
        </gcds-details>
      </div>
      <DemoTopNav v-else slot="menu" :locale="locale" :label="t('administration')" :home="home"
        @home-click="navigateHeader($event, home)">
        <template v-if="auth.profile.value && !login">
          <gcds-nav-link :href="destination('/home')" :current="currentPath === '/home'"
            @click="navigateHeader($event, destination('/home'))">{{ t('home') }}</gcds-nav-link>
          <gcds-nav-group v-for="group in visibleNavigation" :key="group.label"
            :lang="locale" :menu-label="t(group.label)" :open-trigger="t(group.label)">
            <gcds-nav-link v-for="item in group.items" :key="item.path" :href="destination(item.path)"
              :current="currentPath === item.path || currentPath.startsWith(item.path + '/')"
              @click="navigateHeader($event, destination(item.path))">{{ taskLabel(item.label) }}</gcds-nav-link>
          </gcds-nav-group>
          <DemoAccountButton :lang="locale" @activate="leave">{{ t('signOut') }}</DemoAccountButton>
        </template>
        <DemoAccountButton v-else-if="login" :lang="locale" href="#main-content">{{ t('signIn') }}</DemoAccountButton>
      </DemoTopNav>
      <div v-if="hasAgencySwitch && fundingAgency" slot="search" class="funding-agency-switch">
        <span :title="compactNavigation ? fundingAgency.name[locale] : undefined">
          {{ compactNavigation ? fundingAgency.acronym : fundingAgency.name[locale] }}
        </span>
        <NuxtLink :to="home" :aria-label="copy.changeAgency">{{ copy.change }}</NuxtLink>
      </div>
      <DemoBreadcrumbs v-show="breadcrumbs.length" slot="breadcrumb" :lang="locale" :items="breadcrumbs" />
    </gcds-header>
    <DemoMain :with-breadcrumbs="breadcrumbs.length > 0">
      <div v-if="signOutFailed">
        <p role="alert">{{ copy.signOutFailed }}</p>
        <gcds-button :lang="locale" :disabled="loading" @gcdsClick="leave">{{ t('signOut') }}</gcds-button>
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


<style scoped>
.funding-agency-switch {
  display: flex;
  align-items: stretch;
  max-inline-size: 100%;
  font: var(--gcds-search-font);
}
.funding-agency-switch > span {
  display: flex;
  align-items: center;
  min-inline-size: 0;
  min-block-size: var(--gcds-search-max-height);
  padding-inline: var(--gcds-spacing-150);
  border: var(--gcds-search-border-width) solid var(--gcds-search-border-color);
  color: var(--gcds-search-default-text);
  overflow-wrap: anywhere;
}
.funding-agency-switch a {
  display: flex;
  align-items: center;
  min-block-size: 44px;
  padding-inline: var(--gcds-spacing-150);
  background: var(--gcds-button-primary-default-background);
  color: var(--gcds-button-primary-default-text);
  text-decoration: none;
}
.funding-agency-switch a:hover { text-decoration: underline; }
.compact-admin-nav {
  background: var(--gcds-bg-light);
  padding: var(--gcds-spacing-125) 5%;
}
.compact-admin-nav nav { display: grid; gap: var(--gcds-spacing-75); }
.compact-admin-nav a { display: flex; align-items: center; min-block-size: 44px; width: fit-content; }
.compact-admin-nav a[aria-current="page"] { font-weight: 700; }
</style>

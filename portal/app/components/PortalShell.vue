<script setup lang="ts">
import { requiresDemoSignIn, signInReturnPath } from '~/utils/portal-routing'
const props = defineProps<{
  signedIn?: boolean
  userName?: string
  organizationId?: string
  organizationName?: string
}>()
const emit = defineEmits<{ signout: []; reset: [] }>()
const { locale, t, localePath, setLocale } = useLocale()
const route = useRoute()
const signInHref = computed(() => localePath(requiresDemoSignIn(route.path) ? signInReturnPath(route.fullPath) : '/'))
const resetDialog = useTemplateRef('resetDialog')
const resetTrigger = ref<HTMLElement | null>(null)
const languageHref = computed(() => {
  const url = new URL(route.fullPath, 'https://portal.example')
  url.searchParams.set('lang', locale.value === 'en' ? 'fr' : 'en')
  return localePath(`${url.pathname}${url.search}${url.hash}`)
})
const navigation = computed(() => props.organizationId ? [
  { label: t('home'), path: '/home' },
  { label: t('agreements'), path: '/agreements' },
  { label: t('funding'), path: '/funding' },
  { label: t('organizations'), path: '/organizations' }
] : [{ label: t('organizations'), path: '/organizations' }])
function openReset(event: Event) {
  if (event.currentTarget instanceof HTMLElement) resetTrigger.value = event.currentTarget
  resetDialog.value?.showModal()
}
function closeReset() {
  resetDialog.value?.close()
  resetTrigger.value?.focus()
}
function reset() {
  emit('reset')
  closeReset()
}
function focusMain() {
  document.getElementById('main-content')?.focus({ preventScroll: true })
}
function navigateHeader(event: Event, destination: string) {
  if (!(event instanceof MouseEvent) || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  focusMain()
  void navigateTo(destination)
}
function signOut() {
  focusMain()
  emit('signout')
}
watch(() => route.path, async () => {
  await nextTick()
  const destination = route.hash ? document.getElementById(route.hash.slice(1)) : null
  const focusTarget = destination ?? document.getElementById('main-content')
  focusTarget?.focus({ preventScroll: true })
})
</script>

<template>
  <div class="gc-shell" :lang="locale">
    <gcds-header :lang="locale" :lang-href="languageHref" skip-to-href="#main-content">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click.prevent="setLocale(locale === 'en' ? 'fr' : 'en')" />
      <gcds-top-nav slot="menu" :label="t('portal')" alignment="end" :lang="locale">
        <gcds-nav-link slot="home" :href="localePath(signedIn && organizationId ? '/home' : '/')" @click="navigateHeader($event, localePath(signedIn && organizationId ? '/home' : '/'))">{{ t('portal') }}</gcds-nav-link>
        <gcds-nav-link v-for="item in signedIn ? navigation : []" :key="item.path" :href="localePath(item.path)" :current="route.path === item.path" @click="navigateHeader($event, localePath(item.path))">{{ item.label }}</gcds-nav-link>
        <gcds-button v-if="!signedIn" type="link" size="small" class="gc-nav-account" :href="signInHref" @click="navigateHeader($event, signInHref)">{{ t('signIn') }}</gcds-button>
        <gcds-button v-else size="small" class="gc-nav-account gc-nav-signout" @gcdsClick="signOut">{{ t('signOut') }}</gcds-button>
      </gcds-top-nav>
    </gcds-header>
    <main id="main-content" class="gc-main" tabindex="-1">
      <gcds-container layout="page">
        <div v-if="signedIn" class="context-bar" role="group" :aria-label="`${t('organization')}: ${organizationName}. ${t('currentPerson')}: ${userName}`">
          <p><strong>{{ organizationName }}</strong></p>
          <p class="context-person">{{ userName }}</p>
        </div>
        <slot />
      </gcds-container>
    </main>
    <aside class="demo-strip" :aria-label="t('demo')">
      <gcds-container layout="page">
        <div class="demo-strip-inner">
          <p><strong>{{ t('demo') }}</strong><br>{{ t('demoHint') }}</p>
          <gcds-button size="small" button-role="secondary" @gcdsClick="openReset">{{ t('resetDemo') }}</gcds-button>
        </div>
      </gcds-container>
    </aside>
    <gcds-footer :lang="locale" display="compact" />
    <dialog ref="resetDialog" aria-labelledby="reset-title" @cancel="closeReset">
      <h2 id="reset-title">{{ t('resetTitle') }}</h2>
      <p>{{ t('resetDescription') }}</p>
      <div class="form-actions">
        <gcds-button button-role="danger" @gcdsClick="reset">{{ t('resetConfirm') }}</gcds-button>
        <gcds-button button-role="secondary" @gcdsClick="closeReset">{{ t('cancel') }}</gcds-button>
      </div>
    </dialog>
  </div>
</template>

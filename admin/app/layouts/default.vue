<script setup lang="ts">
const { locale, localePath, setLocale, t } = useLocale()
const route = useRoute()
const router = useRouter()
const demo = useAdminDemo()
const { isRoot, activeAgency, actorId, actorOptions, signOut } = useAdminTenancy()
const { available: organizationsAvailable } = useOrganizations()
const hasFundingBreadcrumb = computed(() => !!actorId.value && route.path === '/funding'
  && route.query.record !== undefined && !!activeAgency.value)
const isLogin = computed(() => route.path === '/')
const activeActorLabel = computed(() => actorOptions.value.find(actor => actor.id === actorId.value)?.label ?? '')
const navigation = computed(() => [
  { path: '/workspace', label: t('workspace') },
  { path: '/access', label: t('access') },
  ...(!isRoot.value && activeAgency.value ? [
    { path: '/portal-setup', label: t('portalSetup') },
    { path: '/funding', label: t('funding') },
    { path: '/forms', label: t('forms') },
    ...(organizationsAvailable.value ? [{ path: '/organizations', label: t('organizations') }] : [])
  ] : [])
])
const decisionDialog = useTemplateRef<HTMLDialogElement>('decisionDialog')
const cancelButton = useTemplateRef<HTMLElement>('cancelButton')
const resetFeedback = useTemplateRef<HTMLElement>('resetFeedback')
const decisionTrigger = shallowRef<HTMLElement | null>(null)
const resetResult = ref<'complete' | 'temporary' | null>(null)
const isReset = computed(() => demo.confirmation.value === 'reset')
const languageHref = computed(() => localePath(route.fullPath, locale.value === 'en' ? 'fr' : 'en'))
useHead({ htmlAttrs: { lang: locale } })

function focusMain() { document.getElementById('main-content')?.focus({ preventScroll: true }) }
function primaryClick(event: Event): event is MouseEvent {
  return event instanceof MouseEvent && !event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
}
function navigateHeader(event: Event, destination: string) {
  if (!primaryClick(event)) return
  event.preventDefault()
  if (destination === route.fullPath) { focusMain(); return }
  void router.push(destination)
}
function changeLanguage(event: Event) {
  if (!primaryClick(event)) return
  event.preventDefault()
  void setLocale(locale.value === 'en' ? 'fr' : 'en')
}
function finishDecision(accepted: boolean) {
  decisionDialog.value?.close()
  demo.resolveConfirmation(accepted)
  if (!accepted && decisionTrigger.value?.isConnected) decisionTrigger.value.focus({ preventScroll: true })
}
async function leaveWorkspace() {
  const failure = await router.push(localePath('/'))
  if (!failure) signOut()
}
async function resetDemo() {
  if (!await demo.requestReset()) return
  demo.setDirty(false)
  await router.replace(localePath('/'))
  resetResult.value = demo.resetDemo().kind
  await nextTick()
  resetFeedback.value?.focus({ preventScroll: false })
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (!demo.dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}
watch(demo.confirmation, async confirmation => {
  if (!confirmation) return
  decisionTrigger.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
  await nextTick()
  decisionDialog.value?.showModal()
  cancelButton.value?.focus()
})
watch(() => route.path, async () => {
  await nextTick()
  focusMain()
  window.scrollTo(0, 0)
})
onMounted(() => { window.addEventListener('beforeunload', beforeUnload) })
const removeGuard = router.beforeEach(async (to, from) => {
  if (to.path === from.path || !demo.dirty.value) return true
  const accepted = await demo.requestDiscard()
  if (accepted) demo.setDirty(false)
  return accepted
})
onBeforeUnmount(() => {
  removeGuard()
  window.removeEventListener('beforeunload', beforeUnload)
  demo.resolveConfirmation(false)
})
</script>

<template>
  <div class="admin-shell" :lang="locale">
    <gcds-header :lang="locale" :lang-href="languageHref" skip-to-href="#main-content">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click="changeLanguage" />
      <DemoTopNav slot="menu" :locale="locale" :label="t('administration')"
        :home="localePath(isLogin ? '/' : '/workspace')"
        @home-click="navigateHeader($event, localePath(isLogin ? '/' : '/workspace'))">
        <template v-if="actorId && !isLogin">
          <gcds-nav-link v-for="item in navigation" :key="item.path" :href="localePath(item.path)"
            :current="route.path === item.path || route.path.startsWith(item.path + '/')"
            @click="navigateHeader($event, localePath(item.path))">{{ item.label }}</gcds-nav-link>
          <DemoAccountButton :lang="locale" @activate="leaveWorkspace">{{ t('signOut') }}</DemoAccountButton>
        </template>
        <DemoAccountButton v-else :lang="locale" href="#main-content">{{ t('signIn') }}</DemoAccountButton>
      </DemoTopNav>
      <div v-show="hasFundingBreadcrumb" id="admin-record-breadcrumbs" slot="breadcrumb" />
    </gcds-header>
    <DemoMain :with-breadcrumbs="hasFundingBreadcrumb"><slot v-if="actorId || isLogin" /></DemoMain>
    <aside class="demo-strip" :aria-label="t('demo')">
      <gcds-container layout="page">
        <div v-if="resetResult" ref="resetFeedback" class="reset-feedback" role="status" tabindex="-1">
          <gcds-notice :lang="locale" :notice-role="resetResult === 'complete' ? 'success' : 'warning'" :notice-title="t(resetResult === 'complete' ? 'resetCompleteTitle' : 'resetTemporaryTitle')" notice-title-tag="h2">
            <p>{{ t(resetResult === 'complete' ? 'resetComplete' : 'resetTemporary') }}</p>
          </gcds-notice>
        </div>
        <div class="demo-strip-inner">
          <div>
            <p><strong>{{ t('demo') }}</strong><br>{{ t('demoHint') }}</p>
            <p v-if="actorId && !isLogin" class="active-persona">{{ t('activePersona') }} · {{ activeActorLabel }}</p>
          </div>
          <gcds-button size="small" button-role="secondary" @gcdsClick="resetDemo">{{ t('reset') }}</gcds-button>
        </div>
      </gcds-container>
    </aside>
    <gcds-footer :lang="locale" display="compact" />
    <DemoPreviewPanel v-if="actorId && !isLogin && route.path !== '/preview/journey'"
      :label="locale === 'fr' ? 'Aperçu' : 'Preview'" :journey-label="t('journey')" :journey-path="localePath('/preview/journey')" />
    <dialog ref="decisionDialog" aria-labelledby="decision-title" aria-describedby="decision-description" @cancel.prevent="finishDecision(false)">
      <h2 id="decision-title">{{ t(isReset ? 'resetTitle' : 'discardTitle') }}</h2>
      <p id="decision-description">{{ t(isReset ? 'resetDescription' : 'discardDescription') }}</p>
      <div class="dialog-actions">
        <gcds-button ref="cancelButton" :lang="locale" button-role="secondary" @gcdsClick="finishDecision(false)">{{ t('cancel') }}</gcds-button>
        <gcds-button :lang="locale" button-role="danger" @gcdsClick="finishDecision(true)">{{ t(isReset ? 'reset' : 'discardConfirm') }}</gcds-button>
      </div>
    </dialog>
  </div>
</template>

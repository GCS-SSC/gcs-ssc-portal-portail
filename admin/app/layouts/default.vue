<script setup lang="ts">
const { locale, localePath, setLocale, t } = useLocale()
const route = useRoute()
const router = useRouter()
const demo = useAdminDemo()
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
async function resetDemo() {
  if (!await demo.requestReset()) return
  resetResult.value = demo.resetDemo().kind
  const destination = route.path.startsWith('/organizations') ? '/organizations' : '/forms'
  await router.replace(localePath(destination))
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
    <gcds-header :lang="locale" :lang-href="languageHref" skip-to-href="#main-content" signature-has-link="false">
      <gcds-lang-toggle slot="toggle" :lang="locale" :href="languageHref" @click="changeLanguage" />
      <gcds-top-nav slot="menu" :lang="locale" :label="t('navigation')" alignment="end">
        <gcds-nav-link slot="home" :href="localePath('/forms')" @click="navigateHeader($event, localePath('/forms'))">{{ t('administration') }}</gcds-nav-link>
        <gcds-nav-link :href="localePath('/forms')" :current="route.path.startsWith('/forms')" @click="navigateHeader($event, localePath('/forms'))">{{ t('forms') }}</gcds-nav-link>
        <gcds-nav-link :href="localePath('/organizations')" :current="route.path.startsWith('/organizations')" @click="navigateHeader($event, localePath('/organizations'))">{{ t('organizations') }}</gcds-nav-link>
      </gcds-top-nav>
    </gcds-header>
    <main id="main-content" class="admin-main" tabindex="-1">
      <gcds-container layout="page"><slot /></gcds-container>
    </main>
    <aside class="demo-strip" :aria-label="t('demo')">
      <gcds-container layout="page">
        <div v-if="resetResult" ref="resetFeedback" class="reset-feedback" role="status" tabindex="-1">
          <gcds-notice :lang="locale" :notice-role="resetResult === 'complete' ? 'success' : 'warning'" :notice-title="t(resetResult === 'complete' ? 'resetCompleteTitle' : 'resetTemporaryTitle')" notice-title-tag="h2">
            <p>{{ t(resetResult === 'complete' ? 'resetComplete' : 'resetTemporary') }}</p>
          </gcds-notice>
        </div>
        <div class="demo-strip-inner">
          <p><strong>{{ t('demo') }}</strong><br>{{ t('demoHint') }}</p>
          <gcds-button size="small" button-role="secondary" @gcdsClick="resetDemo">{{ t('reset') }}</gcds-button>
        </div>
      </gcds-container>
    </aside>
    <gcds-footer :lang="locale" display="compact" />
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

<script setup lang="ts">
import { requiresDemoSignIn, signInReturnPath } from '~/utils/portal-routing'
const portal = usePortal()
const { person, organization, storageStatus, storageMessage, ready } = portal
const { t, locale, localize, localePath } = useLocale()
const route = useRoute()
const router = useRouter()
const needsSignIn = computed(() => ready.value && !person.value && requiresDemoSignIn(route.path))
const signInHref = computed(() => localePath(signInReturnPath(route.fullPath)))
watch([ready, () => route.query.organization], ([loaded, id]) => {
  if (loaded && typeof id === 'string' && id !== organization.value?.id) portal.switchOrganization(id)
}, { immediate: true })
watch(ready, loaded => {
  if (loaded && route.query.lang !== 'en' && route.query.lang !== 'fr') locale.value = portal.state.value.locale
}, { immediate: true })
async function signOut() {
  const destination = router.resolve(localePath('/')).fullPath
  const stop = router.afterEach((to, _from, failure) => {
    if (!failure && to.fullPath === destination) portal.signOut()
  })
  try { await router.push(destination) }
  finally { stop() }
}
async function reset() {
  portal.resetDemo()
  await nextTick()
  await navigateTo(localePath('/'))
}
</script>

<template>
  <PortalShell :signed-in="Boolean(person)" :user-name="person?.name" :organization-id="organization?.id" :organization-name="organization ? localize(organization.name) : ''" @signout="signOut" @reset="reset">
    <gcds-notice v-if="storageStatus !== 'ready'" class="feedback-notice" notice-role="warning" :notice-title="t(storageStatus === 'corrupt' ? 'storageCorrupt' : 'storageUnavailable')" notice-title-tag="h2" :lang="locale" role="alert">
      <p v-if="storageMessage === 'identity-migration-unavailable'">{{ t('identityMigrationUnavailable') }}</p>
      <p>{{ t('storageRecovery') }}</p>
      <gcds-button size="small" button-role="secondary" @gcdsClick="reset">{{ t('resetDemo') }}</gcds-button>
    </gcds-notice>
    <section v-if="needsSignIn" class="login-page">
      <gcds-heading tag="h1">{{ t('signInResume') }}</gcds-heading>
      <gcds-text>{{ t('signInResumeHint') }}</gcds-text>
      <gcds-button type="link" :href="signInHref">{{ t('signIn') }}</gcds-button>
    </section>
    <NuxtPage v-if="ready" v-slot="{ Component }">
      <component :is="Component" v-if="!needsSignIn" />
    </NuxtPage>
  </PortalShell>
</template>

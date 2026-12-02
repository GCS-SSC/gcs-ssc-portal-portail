<script setup lang="ts">
import { workspaceCopy } from '~/locales/workspace'

const { locale, localePath, t } = useLocale()
const { activeAgency, isRoot } = useAdminTenancy()
const { available: organizationsAvailable } = useOrganizations()
const copy = computed(() => workspaceCopy[locale.value])
const actions = computed(() => {
  const messages = copy.value
  const agency = activeAgency.value
  const access = { path: '/access', title: t('access'), description: isRoot.value ? messages.rootAccess : messages.agencyAccess }
  if (isRoot.value) return [access]
  if (!agency) return []
  return [
    { path: '/funding', title: t('funding'), description: agency.source === 'manual' ? messages.manualFunding : messages.extensionFunding },
    { path: '/forms', title: t('forms'), description: messages.forms },
    { path: '/portal-setup', title: t('portalSetup'), description: agency.source === 'manual' ? messages.manualSetup : messages.extensionSetup },
    access,
    ...(organizationsAvailable.value ? [{ path: '/organizations', title: t('organizations'), description: messages.organizations }] : []),
  ]
})
</script>

<template>
  <DemoPageHeading :title="t('workspace')" :description="activeAgency?.name" />
  <p v-if="!isRoot && !activeAgency" role="status">{{ copy.noAgency }}</p>
  <section aria-labelledby="workspace-actions">
    <gcds-heading id="workspace-actions" tag="h2">{{ copy.next }}</gcds-heading>
    <DemoTaskPanel>
      <DemoTaskLink v-for="action in actions" :key="action.path" :to="localePath(action.path)"
        :title="action.title" :description="action.description" />
    </DemoTaskPanel>
  </section>
</template>

<style scoped>
section { margin-block: var(--gcds-spacing-400); }
</style>

<script setup lang="ts">
import { computed } from 'vue'
import OrganizationLinkEditor from '~/components/organizations/OrganizationLinkEditor.vue'
import GcsContext from '~/components/organizations/GcsContext.vue'
import { organizationCopy } from '~/locales/organizations'

const route = useRoute()
const { locale, localePath } = useLocale()
const organizations = useOrganizations()
const messages = computed(() => organizationCopy(locale.value))
const requestedId = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
const detail = computed(() => organizations.detail(requestedId.value))
</script>

<template>
  <div class="organization-detail">
    <NuxtLink class="back-link" :to="localePath('/organizations')">{{ messages.back }}</NuxtLink>
    <template v-if="detail.kind === 'found'">
      <h1>{{ detail.portalOrganization.name[locale] }}</h1>
      <dl class="organization-summary">
        <div><dt>{{ messages.portalId }}</dt><dd class="record-id">{{ detail.portalOrganization.id }}</dd></div>
        <div><dt>{{ messages.portalReference }}</dt><dd>{{ detail.portalOrganization.reference }}</dd></div>
        <div><dt>{{ messages.location }}</dt><dd>{{ detail.portalOrganization.city[locale] }}</dd></div>
      </dl>
      <p class="demo-note">{{ messages.localOnly }}</p>

      <div v-if="organizations.storageStatus.value !== 'ready'" role="status" class="storage-notice">
        <gcds-notice :lang="locale" notice-role="warning" :notice-title="organizations.storageStatus.value === 'recovery' ? messages.recoveryTitle : messages.temporaryTitle" notice-title-tag="h2">
          <p>{{ organizations.storageStatus.value === 'recovery' ? messages.recoveryMessage : messages.temporaryMessage }}</p>
        </gcds-notice>
      </div>

      <section class="organization-section" aria-labelledby="organization-link-heading">
        <h2 id="organization-link-heading">{{ messages.gcsLink }}</h2>
        <OrganizationLinkEditor :portal-organization="detail.portalOrganization" :link="detail.link" :gcs-organizations="organizations.sources.gcsOrganizations" />
      </section>
      <section class="organization-section" aria-labelledby="organization-context-heading">
        <h2 id="organization-context-heading">{{ messages.linkedContext }}</h2>
        <GcsContext :detail="detail" />
      </section>
    </template>
    <template v-else>
      <h1>{{ messages.missingHeading }}</h1>
      <p>{{ messages.missingText }}</p>
      <p class="record-id">{{ requestedId }}</p>
    </template>
  </div>
</template>

<style scoped>
.back-link { display: inline-flex; align-items: center; min-height: 44px; }
.organization-summary { margin: 0 0 1.5rem; font-size: .95em; }
.organization-summary > div { display: grid; grid-template-columns: minmax(10rem, 14rem) minmax(0, 1fr); gap: .75rem; margin-block: .4rem; }
.organization-summary dt { font-weight: 700; }
.organization-summary dd { margin: 0; overflow-wrap: anywhere; }
.record-id { color: #555; font-size: .88em; overflow-wrap: anywhere; }
.demo-note { color: #555; font-size: .95em; max-width: 65ch; }
.storage-notice { margin-block: 1.5rem; }
.organization-section { border-top: 1px solid #d6d9dc; margin-block-start: 1.5rem; }
.organization-section > h2 { font-size: 1.8rem; }
@media (max-width: 47.99rem) { .organization-summary > div { grid-template-columns: minmax(0, 1fr); gap: .15rem; margin-block: .75rem; } .organization-section > h2 { font-size: 1.5rem; } }
</style>

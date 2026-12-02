<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { computed, ref, watch } from 'vue'
import { agencyAccessCopy } from '~/locales/common'
import { organizationCopy } from '~/locales/organizations'

const { locale, localePath } = useLocale()
const organizations = useOrganizations()
const { activeAgency, actorId, isRoot } = useAdminTenancy()
const access = computed(() => agencyAccessCopy[locale.value])
const messages = computed(() => organizationCopy(locale.value))
const query = ref('')
const linkFilter = ref<'all' | 'linked' | 'unlinked'>('all')
const rows = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase(locale.value)
  return organizations.sources.value.portalOrganizations.flatMap(portalOrganization => {
    const detail = organizations.detail(portalOrganization.id)
    if (detail.kind !== 'found') return []
    const haystack = `${portalOrganization.name.en} ${portalOrganization.name.fr} ${portalOrganization.id} ${portalOrganization.reference}`.toLocaleLowerCase(locale.value)
    const matchesLink = linkFilter.value === 'all' || (linkFilter.value === 'linked' ? detail.link !== null : detail.link === null)
    return matchesLink && (!needle || haystack.includes(needle)) ? [detail] : []
  })
})

function updateQuery(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') query.value = event.detail
}

function updateFilter(event: Event) {
  if (!(event instanceof CustomEvent)) return
  if (event.detail === 'all' || event.detail === 'linked' || event.detail === 'unlinked') linkFilter.value = event.detail
}

function clearFilters() {
  query.value = ''
  linkFilter.value = 'all'
}
watch(actorId, clearFilters)
</script>

<template>
  <div class="organizations-page">
    <template v-if="isRoot || !activeAgency">
      <DemoPageHeading :title="access.heading" />
      <p>{{ access.guidance }}</p>
      <NuxtLink class="back-link" :to="localePath('/workspace')">{{ access.workspace }}</NuxtLink>
    </template>
    <template v-else-if="!organizations.available.value">
      <DemoPageHeading :title="messages.organizations" />
      <p>{{ activeAgency.name }}</p>
      <p>{{ messages.noAgencyRecords }}</p>
      <NuxtLink class="back-link" :to="localePath('/workspace')">{{ access.workspace }}</NuxtLink>
    </template>
    <template v-else>
    <DemoPageHeading :title="messages.organizations" />
    <p class="prose">{{ messages.intro }}</p>
    <p class="demo-note">{{ messages.localOnly }}</p>

    <div v-if="organizations.storageStatus.value !== 'ready'" role="status" class="storage-notice">
      <gcds-notice :lang="locale" notice-role="warning" :notice-title="organizations.storageStatus.value === 'recovery' ? messages.recoveryTitle : messages.temporaryTitle" notice-title-tag="h2">
        <p>{{ organizations.storageStatus.value === 'recovery' ? messages.recoveryMessage : messages.temporaryMessage }}</p>
      </gcds-notice>
    </div>

    <form class="organization-filters" novalidate @submit.prevent.stop>
      <gcds-input input-id="organization-search" name="organization-search" type="search" :lang="locale" :label="messages.search" :hint="messages.searchHint" :value="query" validate-on="other" @gcdsInput="updateQuery" />
      <gcds-select select-id="organization-link-filter" name="organization-link-filter" :lang="locale" :label="messages.statusFilter" :value="linkFilter" validate-on="other" @gcdsChange="updateFilter">
        <option value="all">{{ messages.all }}</option>
        <option value="linked">{{ messages.linked }}</option>
        <option value="unlinked">{{ messages.unlinked }}</option>
      </gcds-select>
    </form>

    <p role="status">{{ rows.length }} {{ rows.length === 1 ? messages.result : messages.results }}</p>
    <ul v-if="rows.length" class="organization-list">
      <li v-for="row in rows" :key="row.portalOrganization.id">
        <div>
          <h2><NuxtLink :to="localePath(`/organizations/${row.portalOrganization.id}`)">{{ row.portalOrganization.name[locale] }}</NuxtLink></h2>
          <p class="record-id">{{ displayRecordId('organization', row.portalOrganization.id) }}</p>
          <p class="muted">{{ row.portalOrganization.city[locale] }}</p>
        </div>
        <div>
          <p class="link-status">{{ row.link ? messages.linked : messages.unlinked }}</p>
          <template v-if="row.gcsOrganization">
            <p>{{ row.gcsOrganization.name[locale] }}</p>
            <p class="record-id">{{ displayRecordId('organization', row.gcsOrganization.id) }}</p>
          </template>
        </div>
      </li>
    </ul>
    <div v-else>
      <p>{{ messages.noResults }}</p>
      <gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="clearFilters">{{ messages.clearFilters }}</gcds-button>
    </div>
    </template>
  </div>
</template>

<style scoped>
.prose, .demo-note { max-width: 65ch; }
.demo-note, .muted, .record-id { color: #555; }
.demo-note { font-size: .95em; }
.record-id { font-size: .88em; overflow-wrap: anywhere; }
.storage-notice { margin-block: 1.5rem; }
.organization-filters { display: grid; grid-template-columns: minmax(16rem, 2fr) minmax(13rem, 1fr); gap: 1.5rem; align-items: start; margin-block: 1.5rem; }
.organization-filters > * { min-width: 0; }
.organization-list { padding: 0; margin: 0; list-style: none; }
.organization-list > li { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 2rem; border-top: 1px solid #d6d9dc; padding-block: 1.25rem; }
.organization-list h2 { font-size: 1.25rem; margin-block: 0 .5rem; }
.organization-list h2 a { display: inline-flex; align-items: center; min-height: 44px; }
.organization-list p { margin-block: 0 .4rem; overflow-wrap: anywhere; }
.link-status { font-weight: 700; }
@media (max-width: 47.99rem) { .organization-filters, .organization-list > li { grid-template-columns: minmax(0, 1fr); gap: .75rem; } }
</style>

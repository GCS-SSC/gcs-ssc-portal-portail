<script setup lang="ts">
import AdminAudit from './AdminAudit.vue'
import AdminProvisioning from './AdminProvisioning.vue'
import AdminAgencyWorkspace from './AdminAgencyWorkspace.vue'
import AdminRequestError from './AdminRequestError.vue'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ section: 'home' | 'access-log' | 'audit' | 'access' | 'funding' | 'organizations' | 'forms' | 'unavailable' }>()
const { locale, t, localePath } = useLocale()
const route = useRoute()
const { profile } = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const agencies = computed(() => profile.value?.agencies ?? [])
const agency = useFundingAgency()
const fundingTasks = ['funding', 'organizations', 'forms'] as const
const fundingLabels = computed(() => ({
  funding: copy.value.fundingCatalogueTitle,
  organizations: copy.value.organizationLinks,
  forms: t('forms'),
}))
function agencyDestination(path: string, view?: 'catalogue') {
  const query = new URLSearchParams()
  if (agency.value) query.set('agency', agency.value.id)
  if (view) query.set('view', view)
  return localePath(query.size ? path + '?' + query : path)
}
const fundingLinks = computed(() => fundingTasks.map(task => ({
  label: fundingLabels.value[task],
  current: props.section === task,
  to: agencyDestination('/' + task, task === 'funding' ? 'catalogue' : undefined),
})))
const workspaceTasks = computed(() => [
  { title: t('funding'), description: copy.value.fundingStart, to: agencyDestination('/funding', 'catalogue') },
  { title: t('forms'), description: copy.value.formsStart, to: agencyDestination('/forms') },
  { title: t('portalSetup'), description: copy.value.portalSetupUnavailable },
  { title: t('access'), description: profile.value?.isRoot ? copy.value.workspaceAccess : copy.value.workspaceAccessUnavailable,
    to: profile.value?.isRoot ? agencyDestination('/access') : undefined },
  { title: t('organizations'), description: copy.value.organizationStart, to: agencyDestination('/organizations') },
])
const formView = computed(() => {
  if (route.query.view === 'other') return 'other'
  if (route.query.view === 'publish' || route.query.context !== undefined) return 'publish'
  return 'library'
})
const writable = computed(() => Boolean(profile.value?.isRoot) || agency.value?.role === 'administrator' || agency.value?.role === 'editor')
const formLinks = computed(() => {
  const query = new URLSearchParams({ agency: agency.value?.id ?? '' })
  const library = localePath('/forms?' + query)
  const other = localePath('/forms?' + query + '&view=other')
  for (const key of ['context', 'source']) {
    const value = route.query[key]
    if (typeof value === 'string') query.set(key, value)
  }
  query.set('view', 'publish')
  return [
    { label: copy.value.formLibrary, current: formView.value === 'library', to: library },
    { label: copy.value.publishToContext, current: formView.value === 'publish', to: localePath('/forms?' + query) },
    ...(writable.value ? [{ label: copy.value.otherFormsWork, current: formView.value === 'other', to: other }] : []),
  ]
})
const fundingTitle = computed(() => fundingLinks.value.find(item => item.current)?.label ?? '')
const fundingDescription = computed(() => {
  if (props.section === 'funding' && !route.query.record && !route.query.group) return copy.value.fundingStart
  if (props.section === 'organizations' && !route.query.context) return copy.value.organizationStart
  if (props.section === 'forms' && !route.query.context && !route.query.view) return copy.value.formsStart
  return undefined
})
const fundingTrail = useFundingBreadcrumbs()
const streamDetail = computed(() => props.section === 'funding' && (Boolean(route.query.group && route.query.stream)
  || Boolean(fundingTrail.value?.path === route.fullPath && fundingTrail.value.stream)))
const recordDetail = computed(() => streamDetail.value || (props.section === 'forms' && Boolean(route.params.id))
  || (props.section === 'funding' && route.query.record !== undefined && agency.value?.source === 'manual'))
const fundingIndex = computed(() => props.section === 'funding' && route.query.record === undefined
  && route.query.group === undefined && route.query.stream === undefined)
const fundingLanding = computed(() => fundingIndex.value && Boolean(agency.value) && route.query.view !== 'catalogue')
</script>

<template>
  <template v-if="section === 'home'">
    <DemoPageHeading :title="copy.selectFundingAgency" />
    <p v-if="!agencies.length">{{ copy.noAgencies }}</p>
    <section v-else aria-labelledby="funding-agencies">
      <h2 id="funding-agencies">{{ copy.agencies }}</h2>
      <ul class="agency-cards">
        <li v-for="item in agencies" :key="item.id">
          <gcds-card :lang="locale" :card-title="item.acronym" card-title-tag="h3"
            :badge="copy[item.source]" :data-source="item.source"
            :href="localePath('/funding?agency=' + encodeURIComponent(item.id))">
            <span class="agency-card-name">{{ item.name[locale] }}</span>
            <span v-if="item.role">{{ copy[item.role] }}</span>
          </gcds-card>
        </li>
      </ul>
    </section>
  </template>
  <template v-else-if="section === 'audit' || section === 'access-log'">
    <AdminAudit v-if="profile?.isRoot" :kind="section === 'audit' ? 'change' : 'access'" />
    <template v-else><DemoPageHeading :title="t(section === 'audit' ? 'audit' : 'accessLog')" /><AdminRequestError code="forbidden" /></template>
  </template>
  <template v-else-if="section === 'access'">
    <AdminProvisioning v-if="profile?.isRoot" />
    <template v-else><DemoPageHeading :title="t('access')" /><AdminRequestError code="forbidden" /></template>
  </template>
  <template v-else-if="section === 'unavailable'">
    <DemoPageHeading :title="copy.unavailableRoute" />
    <p><NuxtLink :to="localePath('/home')">{{ t('home') }}</NuxtLink></p>
  </template>
  <template v-else-if="fundingLanding && agency">
    <DemoPageHeading :title="copy.workspaceTitle" :description="agency.name[locale]" />
    <section class="funding-tasks" aria-labelledby="funding-tasks">
      <gcds-heading id="funding-tasks" tag="h2">{{ copy.workspaceTasks }}</gcds-heading>
      <DemoTaskPanel>
        <template v-for="item in workspaceTasks" :key="item.title">
          <DemoTaskLink v-if="item.to" :title="item.title" :description="item.description" :to="item.to" />
          <div v-else>
            <strong class="unavailable-task">{{ item.title }}</strong>
            <gcds-text margin-bottom="0" size="small">{{ item.description }}</gcds-text>
          </div>
        </template>
      </DemoTaskPanel>
    </section>
  </template>
  <template v-else>
    <DemoPageHeading v-if="!recordDetail || !agency" :title="fundingTitle" :description="fundingDescription" />
    <div class="funding-workspace">
      <div v-if="agency && !fundingIndex && !streamDetail" class="funding-sidebar">
        <WorkspaceSectionNav :label="copy.fundingWorkspace" :items="fundingLinks" />
        <WorkspaceSectionNav v-if="section === 'forms'" :label="t('forms')" :items="formLinks" />
      </div>
      <div class="funding-content">
        <p v-if="!agencies.length">{{ copy.noAgencies }}</p>
        <template v-else>
          <AdminAgencyWorkspace v-if="agency" :key="section + agency.id" :agency="agency" :writable="writable" :section="section" :form-view="formView" />
          <template v-else>
            <AdminRequestError v-if="route.query.agency !== undefined" code="forbidden" />
            <NuxtLink :to="localePath('/home')">{{ copy.chooseAgencyOnHome }}</NuxtLink>
          </template>
        </template>
      </div>
    </div>
  </template>
</template>


<style scoped>
.funding-tasks { margin-block: var(--gcds-spacing-400); }
.unavailable-task { display: inline-flex; align-items: center; min-height: 44px; }
.funding-workspace { display: grid; gap: var(--gcds-spacing-400); }
.funding-content { min-inline-size: 0; }
.funding-sidebar > nav + nav { margin-block-start: var(--gcds-spacing-300); }
@media (min-width: 64rem) {
  .funding-workspace:has(.funding-sidebar) { grid-template-columns: minmax(0, 1fr) minmax(0, 4fr); }
}
.agency-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 22rem));
  gap: var(--gcds-spacing-300);
  grid-auto-rows: 1fr;
  list-style: none;
  padding: 0;
}
.agency-cards gcds-card { height: 100%; overflow-wrap: anywhere; }
.agency-card-name { display: block; margin-block-end: var(--gcds-spacing-100); }
.agency-cards gcds-card[data-source='extension'] { --gcds-card-badge-background-color: #25643c; }
</style>

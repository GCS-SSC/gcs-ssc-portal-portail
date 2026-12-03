<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import type { ApplicantSubject } from '~/domain/applicant-business'
import { organizationsApi, organizationsSchema } from '~/domain/applicant-organization'
import ApplicantCatalogue from './ApplicantCatalogue.vue'
import ApplicantAccess from './ApplicantAccess.vue'
import ApplicantInvitations from './ApplicantInvitations.vue'
import ApplicantNotifications from './ApplicantNotifications.vue'
import ApplicantOrganizationEntry from './ApplicantOrganizationEntry.vue'
import ApplicantOrganizationHome from './ApplicantOrganizationHome.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'
import ApplicantSubmissionReceipt from './ApplicantSubmissionReceipt.vue'
import ApplicantSubmissionWorkspace from './ApplicantSubmissionWorkspace.vue'

const route = useRoute()
const { t, locale, portalPath } = usePortalLocale()
const { user, status, refresh } = useApplicantSession()
const { data: organizations, status: organizationStatus, load } = useApplicantResource(
  () => user.value ? organizationsApi : undefined, organizationsSchema
)
const organization = computed(() => {
  const selected = readRouteId('organization', route.query.organization)
  return selected === undefined
    ? organizations.value?.[0]
    : organizations.value?.find(item => item.id === selected)
})
const routeId = computed(() => typeof route.params.id === 'string' ? readRouteId(route.path.startsWith('/funding/') ? 'opportunity' : 'agreement', route.params.id) : undefined)
const agencyId = computed(() => typeof route.query.agency === 'string' ? readRouteId('agency', route.query.agency) : undefined)
const catalogueKind = computed(() => {
  if (route.name === 'agreements' || route.name === 'agreements-id' || route.name === 'agreements-id-form-categories-categoryId') return 'agreement'
  if (route.name === 'funding' || route.name === 'funding-id') return 'opportunity'
  return undefined
})
const subject = computed<ApplicantSubject | undefined>(() => {
  switch (route.name) {
    case 'agreements-id-forms-formId': return 'agreement'
    case 'agreements-id-claims': return 'claim'
    case 'agreements-id-forecasts': return 'forecast'
    case 'funding-id-apply': return 'application'
  }
})
const formId = computed(() => typeof route.params.formId === 'string' ? readRouteId('form', route.params.formId) : undefined)
const categoryId = computed(() => typeof route.params.categoryId === 'string' ? route.params.categoryId : undefined)
const target = computed(() => organization.value && routeId.value && subject.value ? {
  organizationId: organization.value.id, contextId: routeId.value, agencyId: agencyId.value, formId: formId.value, subject: subject.value,
} : undefined)
const draftId = computed(() => typeof route.query.draft === 'string' ? readRouteId('draft', route.query.draft) : undefined)
const submissionId = computed(() => typeof route.query.submission === 'string' ? readRouteId('submission', route.query.submission) : undefined)
const invalidRecordId = computed(() =>
  [routeId.value, agencyId.value, formId.value, draftId.value, submissionId.value].includes('')
  || [route.query.agency, route.query.draft, route.query.submission]
    .some(value => value !== undefined && typeof value !== 'string'))
const revision = computed(() => typeof route.query.revision === 'string' ? route.query.revision : undefined)
const workspaceKey = computed(() => JSON.stringify([target.value, route.path, draftId.value, submissionId.value, revision.value]))
const profile = computed(() => route.path === '/people-and-profile')
const invitation = computed(() => {
  if (!profile.value || !route.hash.startsWith('#invitation=')) return undefined
  return new URLSearchParams(route.hash.slice(1)).get('invitation') || undefined
})

async function organizationSelected(id: string) {
  await navigateTo(portalPath(profile.value ? '/people-and-profile' : '/home', { organization: id }))
  await load()
}

function switchOrganization(event: Event) {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return
  const id = event.detail
  if (!organizations.value?.some(item => item.id === id)) return
  void navigateTo(portalPath(profile.value ? '/people-and-profile' : '/home', { organization: id }))
}
</script>

<template>
  <p v-if="status === 'loading'" role="status">{{ t('Checking your session…', 'Vérification de votre session…') }}</p>
  <div v-else-if="status === 'error'" role="alert">
    <p>{{ t('Your session could not be checked.', 'Impossible de vérifier votre session.') }}</p>
    <gcds-button :lang="locale" @click="refresh">{{ t('Try again', 'Réessayer') }}</gcds-button>
  </div>
  <ApplicantAccess v-else-if="!user" />
  <template v-else>
    <gcds-select v-if="organizations && (organizations.length > 1 || (!organization && organizations.length))"
      class="applicant-organization-select" select-id="selected-organization" name="organization" :lang="locale"
      :label="t('Organization', 'Organisation')" :value="organization?.id ?? ''"
      :default-value="t('Select an organization', 'Sélectionner une organisation')" @gcdsChange="switchOrganization">
      <option v-for="item in organizations" :key="item.id" :value="item.id">{{ item.name }}</option>
    </gcds-select>

    <template v-if="profile">
      <DemoPageHeading :title="t('People and profile', 'Personnes et profil')" :description="organization?.name" />
      <p>{{ user.name }} · {{ user.email }}</p>
    </template>
    <ApplicantOrganizationEntry v-if="invitation" :key="invitation" :invitation="invitation" @selected="organizationSelected" />
    <ApplicantResourceNotice v-else-if="organizationStatus !== 'ready'" :state="organizationStatus" @retry="load" />
    <ApplicantResourceNotice v-else-if="invalidRecordId" state="unavailable" />
    <template v-else-if="profile">
      <ApplicantInvitations v-if="organization?.role === 'owner'" :key="organization.id" :organization-id="organization.id" />
      <ApplicantOrganizationEntry @selected="organizationSelected" />
    </template>
    <ApplicantNotifications v-else-if="organization && route.path === '/notifications'" :key="organization.id"
      :organization-id="organization.id" :organization-name="organization.name" />
    <ApplicantCatalogue v-else-if="organization && catalogueKind"
      :key="JSON.stringify([organization.id, catalogueKind, routeId, agencyId, categoryId])" :kind="catalogueKind"
      :organization-id="organization.id" :organization-name="organization.name" :context-id="routeId" :agency-id="agencyId" :category-id="categoryId" />
    <ApplicantSubmissionReceipt v-else-if="target && submissionId" :key="workspaceKey" :target="target"
      :submission-id="submissionId" :revision="revision" :workspace-path="route.path" />
    <ApplicantSubmissionWorkspace v-else-if="target" :key="workspaceKey" :target="target"
      :workspace-path="route.path" :draft-id="draftId" :form-id="formId" />
    <ApplicantOrganizationHome v-else-if="organization" :organization="organization" />
    <template v-else>
      <DemoPageHeading :title="t('Home', 'Accueil')" />
      <ApplicantResourceNotice v-if="organizations?.length" state="unavailable" />
      <ApplicantOrganizationEntry v-else @selected="organizationSelected" />
    </template>
  </template>
</template>

<style scoped>
.applicant-organization-select { display: block; max-width: 26rem; }
</style>

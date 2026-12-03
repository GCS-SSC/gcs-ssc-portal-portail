<script setup lang="ts">
import { canonicalPagePath } from '../../../../shared/page-locales'
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { submissionRecordKind } from '~/domain/applicant-business'
import type { ApplicantSubject } from '~/domain/applicant-business'
import { organizationsApi, organizationsSchema } from '~/domain/applicant-organization'
import ApplicantApplicationHistory from './ApplicantApplicationHistory.vue'
import ApplicantCatalogue from './ApplicantCatalogue.vue'
import ApplicantAccess from './ApplicantAccess.vue'
import ApplicantPeople from './ApplicantPeople.vue'
import ApplicantNotifications from './ApplicantNotifications.vue'
import ApplicantOrganizationEntry from './ApplicantOrganizationEntry.vue'
import ApplicantOrganizationHome from './ApplicantOrganizationHome.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'
import ApplicantSubmissionReceipt from './ApplicantSubmissionReceipt.vue'
import ApplicantSubmissionWorkspace from './ApplicantSubmissionWorkspace.vue'

const props = defineProps<{ view: ApplicantSubject | 'entry' | 'home' | 'profile' | 'notifications' | 'agreements' | 'opportunities' | 'application-history' }>()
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
const routeId = computed(() => typeof route.params.id === 'string' ? readRouteId(canonicalPagePath(route.path).startsWith('/funding/') ? 'opportunity' : 'agreement', route.params.id) : undefined)
const agencyId = computed(() => typeof route.query.agency === 'string' ? readRouteId('agency', route.query.agency) : undefined)
const catalogueKind = computed(() => {
  if (props.view === 'agreements') return 'agreement'
  if (props.view === 'opportunities') return 'opportunity'
})
const subject = computed<ApplicantSubject | undefined>(() => {
  if (props.view === 'agreement' || props.view === 'claim' || props.view === 'forecast' || props.view === 'application') return props.view
})
const formId = computed(() => typeof route.params.formId === 'string' ? readRouteId('form', route.params.formId) : undefined)
const categoryId = computed(() => typeof route.params.categoryId === 'string' ? readRouteId('category', route.params.categoryId) : undefined)
const target = computed(() => organization.value && routeId.value && subject.value ? {
  organizationId: organization.value.id, contextId: routeId.value, agencyId: agencyId.value, formId: formId.value, subject: subject.value,
} : undefined)
const draftId = computed(() => typeof route.query.draft === 'string' ? readRouteId('draft', route.query.draft) : undefined)
const submissionId = computed(() => typeof route.query.submission === 'string' ? readRouteId(submissionRecordKind(subject.value), route.query.submission) : undefined)
const invalidRecordId = computed(() =>
  [routeId.value, agencyId.value, formId.value, categoryId.value, draftId.value, submissionId.value].includes('')
  || [route.query.agency, route.query.draft, route.query.submission]
    .some(value => value !== undefined && typeof value !== 'string'))
const revision = computed(() => typeof route.query.revision === 'string' ? route.query.revision : undefined)
const workspaceKey = computed(() => JSON.stringify([target.value, canonicalPagePath(route.path), draftId.value, submissionId.value, revision.value]))
const profile = computed(() => props.view === 'profile')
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
  void navigateTo(portalPath('/home', { organization: id }))
}
</script>

<template>
  <p v-if="status === 'loading'" role="status">{{ t('Checking your session…', 'Vérification de votre session…') }}</p>
  <div v-else-if="status === 'error'" role="alert">
    <p>{{ t('Your session could not be checked.', 'Impossible de vérifier votre session.') }}</p>
    <gcds-button :lang="locale" @click="refresh">{{ t('Try again', 'Réessayer') }}</gcds-button>
  </div>
  <ApplicantAccess v-else-if="!user" />
  <NuxtLink v-else-if="view === 'entry'" :to="portalPath('/home')">{{ t('Continue to Home', 'Continuer vers l’accueil') }}</NuxtLink>
  <template v-else>
    <template v-if="profile && (!organization || invitation)">
      <DemoPageHeading :title="t('People and profile', 'Personnes et profil')" :description="organization?.name" />
      <p>{{ user.name }} · {{ user.email }}</p>
    </template>
    <ApplicantOrganizationEntry v-if="invitation" :key="invitation" :invitation="invitation" @selected="organizationSelected" />
    <ApplicantResourceNotice v-else-if="organizationStatus !== 'ready'" :state="organizationStatus" @retry="load" />
    <ApplicantResourceNotice v-else-if="invalidRecordId" state="unavailable" />
    <ApplicantPeople v-else-if="profile && organization" :key="organization.id" :organization="organization"
      :name="user.name" :email="user.email" @selected="organizationSelected" @transferred="load" />
    <ApplicantOrganizationEntry v-else-if="profile" @selected="organizationSelected" />
    <ApplicantNotifications v-else-if="organization && view === 'notifications'" :key="organization.id"
      :organization-id="organization.id" :organization-name="organization.name" />
    <ApplicantCatalogue v-else-if="organization && catalogueKind"
      :key="JSON.stringify([organization.id, catalogueKind, routeId, agencyId, categoryId])" :kind="catalogueKind"
      :organization-id="organization.id" :context-id="routeId" :agency-id="agencyId" :category-id="categoryId" />
    <ApplicantSubmissionReceipt v-else-if="target && submissionId" :key="workspaceKey" :target="target"
      :submission-id="submissionId" :revision="revision" :workspace-path="route.path" />
    <ApplicantSubmissionWorkspace v-else-if="target" :key="workspaceKey" :target="target"
      :workspace-path="route.path" :draft-id="draftId" :form-id="formId" />
    <ApplicantApplicationHistory v-else-if="organization && view === 'application-history'"
      :key="organization.id" :organization-id="organization.id" />
    <ApplicantOrganizationHome v-else-if="organization" :key="organization.id" :organization="organization">
      <gcds-select v-if="view === 'home' && organizations && organizations.length > 1"
        class="applicant-organization-select" select-id="selected-organization" name="organization" :lang="locale"
        :label="t('Organization', 'Organisation')" :value="organization?.id ?? ''"
        :default-value="t('Select an organization', 'Sélectionner une organisation')" @gcdsChange="switchOrganization">
        <option v-for="item in organizations" :key="item.id" :value="item.id">{{ item.name }}</option>
      </gcds-select>
    </ApplicantOrganizationHome>
    <template v-else>
      <DemoPageHeading :title="t('Home', 'Accueil')" />
      <template v-if="organizations?.length">
        <ApplicantResourceNotice state="unavailable" />
        <NuxtLink :to="portalPath('/home')">{{ t('Return to Home', 'Retour à l’accueil') }}</NuxtLink>
      </template>
      <ApplicantOrganizationEntry v-else @selected="organizationSelected" />
    </template>
  </template>
</template>

<style scoped>
.applicant-organization-select { display: block; max-width: 26rem; }
</style>

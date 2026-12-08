<script setup lang="ts">
import { organizationApi, organizationDetailSchema, peopleSection } from '~/domain/applicant-organization'
import type { ApplicantOrganization } from '~/domain/applicant-organization'
import ApplicantInvitations from './ApplicantInvitations.vue'
import ApplicantOrganizationEntry from './ApplicantOrganizationEntry.vue'
import ApplicantOwnership from './ApplicantOwnership.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'
import ApplicantAgreementPermissions from './ApplicantAgreementPermissions.vue'

const props = defineProps<{ organization: ApplicantOrganization; name: string; email: string }>()
const emit = defineEmits<{ selected: [id: string]; transferred: [] }>()
const { locale, t, portalPath } = usePortalLocale()
const route = useRoute()
const { data, status, load } = useApplicantResource(organizationApi(props.organization.id), organizationDetailSchema)
const owner = computed(() => data.value?.role === 'owner')
const section = computed(() => peopleSection(route.query.section))
const title = computed(() => t('People and profile', 'Personnes et profil'))
const heading = useTemplateRef<HTMLElement>('heading')
const transferred = ref(false)
function path(section: string) {
  return portalPath('/people-and-profile', {
    organization: props.organization.id, ...(section === 'profile' ? {} : { section }),
  })
}
watch(section, async next => {
  if (next === 'people' || next === 'transfer') void load()
  await nextTick()
  heading.value?.focus()
})
async function onTransfer() {
  await navigateTo(path('profile'))
  await load()
  emit('transferred')
  transferred.value = true
}
</script>

<template>
  <div class="people-content">
    <div ref="heading" tabindex="-1"><DemoPageHeading :title="title" :description="organization.name" /></div>
    <p v-if="transferred" role="status">{{ t('Ownership transferred.', 'La propriété a été transférée.') }}</p>
    <ApplicantResourceNotice v-if="status === 'error' || status === 'unavailable' || (status === 'loading' && !data)" :state="status" @retry="load" />
    <template v-else-if="section === 'profile'">
      <gcds-heading tag="h2">{{ t('Profile', 'Profil') }}</gcds-heading>
      <p>{{ name }} · {{ email }}</p>
      <p>{{ owner ? t('Organization owner', 'Propriétaire de l’organisation') : t('Organization member', 'Membre de l’organisation') }}</p>
      <NuxtLink :to="path('people')">{{ t('View agreement permissions', 'Consulter les permissions liées aux ententes') }}</NuxtLink>
    </template>
    <ApplicantAgreementPermissions v-else-if="section === 'people' && data"
      :organization="data" :name="name" @saved="load" />
    <ApplicantOrganizationEntry v-else-if="section === 'register'" @selected="emit('selected', $event)" />
    <ApplicantInvitations v-else-if="section === 'invitations' && owner" :organization-id="organization.id" />
    <ApplicantOwnership v-else-if="section === 'transfer' && owner && data"
      :organization-id="organization.id" :members="data.members" @transferred="onTransfer" />
    <ApplicantResourceNotice v-else state="unavailable" />
  </div>
</template>

<style scoped>
.people-content { min-width: 0; overflow-wrap: anywhere; }
</style>

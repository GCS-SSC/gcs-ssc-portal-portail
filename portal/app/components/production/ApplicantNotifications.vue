<script setup lang="ts">
import { z } from 'zod'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{ organizationId: string, organizationName: string }>()
const { t, locale, portalPath } = usePortalLocale()
const notices = z.array(z.object({
  id: z.string(), submissionId: z.string(), agencyId: z.string(), agreementId: z.string(),
  subject: z.enum(['claim', 'forecast']),
  action: z.enum(['return-offered', 'return-confirmed', 'information-requested']),
  message: z.string().nullable(), createdAt: z.iso.datetime(),
}))
const { data, status, load } = useApplicantResource(
  '/api/business/organizations/' + encodeURIComponent(props.organizationId) + '/notifications', notices,
)
const title = computed(() => ({
  'information-requested': t('Information requested', 'Renseignements demandés'),
  'return-offered': t('Submission returned', 'Soumission retournée'),
  'return-confirmed': t('Correction ready', 'Correction disponible'),
}))
</script>

<template>
  <DemoPageHeading :title="t('Notifications', 'Notifications')" :description="organizationName" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <ul v-else-if="data?.length" class="notification-list">
    <li v-for="item in data" :key="item.id">
      <h2>
        <NuxtLink :to="portalPath(
          '/agreements/' + encodeURIComponent(item.agreementId) + (item.subject === 'claim' ? '/claims' : '/forecasts'),
          { organization: organizationId, agency: item.agencyId, submission: item.submissionId },
        )">{{ title[item.action] }}</NuxtLink>
      </h2>
      <p v-if="item.message">{{ item.message }}</p>
      <time :datetime="item.createdAt">{{ new Date(item.createdAt).toLocaleString(locale) }}</time>
    </li>
  </ul>
  <p v-else>{{ t('There are no notifications that require your action.', 'Aucune notification ne requiert votre intervention.') }}</p>
</template>

<style scoped>
.notification-list { display: grid; gap: var(--gcds-spacing-300); }
.notification-list h2 { font: var(--gcds-font-h5-desktop); margin: 0; }
.notification-list a { display: inline-flex; align-items: center; min-height: 44px; }
.notification-list p { overflow-wrap: anywhere; }
</style>

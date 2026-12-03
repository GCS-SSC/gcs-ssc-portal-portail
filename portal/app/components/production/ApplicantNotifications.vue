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
  '/v1/business/organizations/' + encodeURIComponent(props.organizationId) + '/notifications', notices,
)
const title = computed(() => ({
  'information-requested': t('Information requested', 'Renseignements demandés'),
  'return-offered': t('Submission returned', 'Soumission retournée'),
  'return-confirmed': t('Correction ready', 'Correction disponible'),
}))
const date = (value: string) => new Date(value).toLocaleDateString(locale.value, { dateStyle: 'long', timeZone: 'UTC' })
</script>

<template>
  <DemoPageHeading :title="t('Notifications', 'Notifications')" :description="organizationName" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <section v-else-if="data?.length">
    <gcds-heading tag="h2">{{ t('Requests that need your attention', 'Demandes qui nécessitent votre attention') }}</gcds-heading>
    <ul class="notification-list">
      <li v-for="item in data" :key="item.id" class="notification-row">
        <div>
          <h3>{{ title[item.action] }}</h3>
          <p v-if="item.message">{{ item.message }}</p>
          <p><time :datetime="item.createdAt">{{ date(item.createdAt) }}</time></p>
        </div>
        <NuxtLink :to="portalPath(
          '/agreements/' + encodeURIComponent(item.agreementId) + (item.subject === 'claim' ? '/claims' : '/forecasts'),
          { organization: organizationId, agency: item.agencyId, submission: item.submissionId },
        )">{{ t('Respond to request', 'Répondre à la demande') }}<span class="notification-sr-only"> · {{ title[item.action] }}</span></NuxtLink>
      </li>
    </ul>
  </section>
  <p v-else>{{ t('There are no notifications that require your action.', 'Aucune notification ne requiert votre intervention.') }}</p>
</template>

<style scoped>
.notification-list { padding: 0; margin: 0; list-style: none; }
.notification-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--gcds-spacing-100) var(--gcds-spacing-300);
  padding-block: var(--gcds-spacing-300);
  border-bottom: 1px solid var(--gcds-color-grayscale-300, #d6d9dc);
  overflow-wrap: anywhere;
}
.notification-row h3 { font: var(--gcds-heading-h6-desktop); margin: 0; }
.notification-row p { font: var(--gcds-font-text-small); margin: var(--gcds-spacing-50) 0 0; }
.notification-row a { display: inline-flex; align-items: center; min-height: 44px; }
.notification-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>

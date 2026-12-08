<script setup lang="ts">
import { SurveyColumnFilters } from '@gcs-ssc-portal-portail/forms/components'
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { agreementFollowUpsSchema, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'
import PortalAgreementRecord from './PortalAgreementRecord.vue'

const props = defineProps<{ publication: ApplicantPublication; section: 'communications' | 'revisions' }>()
const { t, locale, portalPath } = usePortalLocale()
const subjectLabel = useApplicantSubjectLabels()
const query = computed(() => ({
  organization: props.publication.link.organizationId, agency: props.publication.agencyId,
}))
const contextId = computed(() => props.publication.link.contextId)
const { data, status, load } = useApplicantResource(() => '/v1/business/organizations/'
  + encodeURIComponent(query.value.organization) + '/agreements/' + encodeURIComponent(contextId.value)
  + '/follow-ups?' + new URLSearchParams({ agency: query.value.agency }), agreementFollowUpsSchema)
const communication = computed(() => props.section === 'communications')
const title = computed(() => communication.value ? 'Communications' : t('Revisions', 'Révisions'))
const searchLabel = computed(() => communication.value ? t('Search conversations', 'Rechercher des conversations') : t('Search revisions', 'Rechercher des révisions'))
const filters = ref({ topic: '', status: '', date: '' })
const search = ref('')
const dateFormatter = computed(() => new Intl.DateTimeFormat(locale.value + '-CA', { dateStyle: 'medium', timeZone: 'UTC' }))
const statusLabels = computed(() => ({
  pending: t('Pending', 'En attente'), resolved: t('Resolved', 'Résolue'), offered: t('Returned for revision', 'Retournée pour modification'),
  confirmed: t('Ready for revision', 'Prête pour révision'), pickup: t('Pickup requested', 'Reprise demandée'),
}))
const columns = computed(() => [
  { field: 'label', header: t('Subject', 'Objet'), slotted: true, rowHeader: true },
  { field: 'topic', header: t('Topic', 'Sujet') },
  { field: 'status', header: t('Status', 'État') },
  { field: 'date', header: communication.value ? t('Last message', 'Dernier message') : t('Date returned', 'Date de retour') },
])
const entries = computed(() => (data.value ?? []).filter(item => item.kind === props.section)
  .sort((left, right) => Number(right.status === 'pending') - Number(left.status === 'pending'))
  .map(item => ({
    id: JSON.stringify([item.submissionId, item.revision, item.followUpId]),
    label: communication.value ? item.message : displayRecordId(item.subject, item.submissionId) + ' · ' + t('Version', 'Version') + ' ' + item.revision,
    topic: subjectLabel(item.subject), status: statusLabels.value[item.status], date: dateFormatter.value.format(new Date(item.date)),
    to: portalPath('/agreements/' + encodeURIComponent(contextId.value) + (item.subject === 'claim' ? '/claims' : '/forecasts'), {
      ...query.value, submission: item.submissionId, revision: String(item.revision), from: props.section, followUp: item.followUpId,
    }),
  })))
const filterOptions = computed(() => columns.value.flatMap(column => {
  if (column.field === 'label') return []
  const key = column.field === 'topic' || column.field === 'status' ? column.field : 'date'
  return [{ key, label: column.header, values: [...new Set(entries.value.map(row => row[key]))] }]
}))
const rows = computed(() => entries.value.filter(row =>
  [row.label, row.topic, row.status, row.date].some(value => value.toLocaleLowerCase(locale.value).includes(search.value.trim().toLocaleLowerCase(locale.value)))
  && (!filters.value.topic || row.topic === filters.value.topic)
  && (!filters.value.status || row.status === filters.value.status)
  && (!filters.value.date || row.date === filters.value.date)))
watch(locale, () => { filters.value = { topic: '', status: '', date: '' } })
</script>

<template>
  <DemoPageHeading :title="publication.context.title[locale]"
    :description="publication.context.agreementNumber ?? displayRecordId('agreement', contextId)" />
  <gcds-heading tag="h2">{{ title }}</gcds-heading>
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <template v-else-if="entries.length">
    <form role="search" @submit.prevent>
      <gcds-input :lang="locale" input-id="follow-up-search" name="follow-up-search" :label="searchLabel"
        :value="search" validate-on="other" @gcdsInput="search = $event.detail" />
    </form>
    <SurveyColumnFilters v-model="filters" :lang="locale" :options="filterOptions" />
    <gcds-table v-if="rows.length && communication" :lang="locale" :columns.prop="columns" :data.prop="rows">
      <NuxtLink v-for="(row, index) in rows" :key="row.id" :slot="`cell-${index}-label`" class="follow-up-link" :to="row.to">{{ row.label }}</NuxtLink>
    </gcds-table>
    <ul v-else-if="rows.length" class="financial-history">
      <li v-for="row in rows" :key="row.id">
        <PortalAgreementRecord heading-tag="h3" :title="row.label" :status="row.status" :note="row.topic"
          :metadata="`${t('Date returned', 'Date de retour')} · ${row.date}`"
          :view-label="t('View submission', 'Voir la soumission')" :to="row.to" />
      </li>
    </ul>
    <p v-else role="status">{{ t('No records match your search or filters.', 'Aucun dossier ne correspond à votre recherche ou à vos filtres.') }}</p>
  </template>
  <p v-else>{{ communication ? t('There are no conversations for this agreement.', 'Cette entente ne contient aucune conversation.')
    : t('There are no submissions awaiting revision.', 'Aucune soumission n’est en attente de révision.') }}</p>
</template>

<style scoped>
.follow-up-link { overflow-wrap: anywhere; }
</style>

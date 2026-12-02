<script setup lang="ts">
import { bundlePath, catalogueApi, publicationsSchema, recordPath, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{
  kind: 'agreement' | 'opportunity'
  organizationId: string
  organizationName: string
  contextId?: string
  agencyId?: string
}>()
const { t, locale, portalPath } = usePortalLocale()
const subjectLabel = useApplicantSubjectLabels()
const { data, status, load } = useApplicantResource(catalogueApi(props.organizationId, props.kind), publicationsSchema)
const record = computed(() => {
  const matches = data.value?.filter(item => item.link.contextId === props.contextId && (!props.agencyId || item.agencyId === props.agencyId))
  return matches?.length === 1 ? matches[0] : undefined
})
const title = computed(() => props.kind === 'agreement' ? t('Agreements', 'Ententes') : t('Funding opportunities', 'Occasions de financement'))
const date = (value: string) => new Date(value).toLocaleDateString(locale.value, { dateStyle: 'long' })
const query = (publication: ApplicantPublication) => ({ organization: props.organizationId, agency: publication.agencyId })
</script>

<template>
  <DemoPageHeading :title="record?.context.title[locale] ?? title" :description="organizationName" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <template v-else-if="record">
    <dl>
      <dt>{{ t('Opens', 'Ouverture') }}</dt>
      <dd><time :datetime="record.context.opensAt">{{ date(record.context.opensAt) }}</time></dd>
      <dt>{{ t('Closes', 'Clôture') }}</dt>
      <dd><time :datetime="record.context.closesAt">{{ date(record.context.closesAt) }}</time></dd>
    </dl>
    <gcds-heading tag="h2">{{ t('Forms and submissions', 'Formulaires et soumissions') }}</gcds-heading>
    <ul class="applicant-results">
      <li v-for="bundle in record.bundles" :key="bundle.subject">
        <NuxtLink :to="portalPath(bundlePath(record, bundle), query(record))">{{ subjectLabel(bundle.subject) }}</NuxtLink>
        <ul v-if="bundle.forms.length">
          <li v-for="form in bundle.forms" :key="form.formId">{{ form.definition.title[locale] }}</li>
        </ul>
      </li>
    </ul>
  </template>
  <template v-else-if="contextId">
    <ApplicantResourceNotice state="unavailable" />
    <NuxtLink :to="portalPath(kind === 'agreement' ? '/agreements' : '/funding', { organization: organizationId })">{{ title }}</NuxtLink>
  </template>
  <ul v-else-if="data?.length" class="applicant-results">
    <li v-for="publication in data" :key="publication.publicationId">
      <NuxtLink :to="portalPath(recordPath(publication), query(publication))">{{ publication.context.title[locale] }}</NuxtLink>
      <p>{{ t('Closes', 'Clôture') }} <time :datetime="publication.context.closesAt">{{ date(publication.context.closesAt) }}</time></p>
    </li>
  </ul>
  <p v-else>{{ kind === 'agreement' ? t('No agreements are available to you for this organization.', 'Aucune entente ne vous est accessible pour cette organisation.') : t('No funding opportunities are available to you for this organization.', 'Aucune occasion de financement ne vous est accessible pour cette organisation.') }}</p>
</template>

<style scoped>
.applicant-results { display: grid; gap: var(--gcds-spacing-200); }
.applicant-results a { display: inline-flex; align-items: center; min-height: 44px; }
dd { margin-inline-start: 0; margin-block-end: var(--gcds-spacing-200); }
</style>

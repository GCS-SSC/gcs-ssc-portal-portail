<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { agreementCategoryPath, agreementFormPath, bundlePath, catalogueApi, publicationsSchema, recordPath, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'
import ApplicantCatalogueList from './ApplicantCatalogueList.vue'
import ApplicantAgreementProfile from './ApplicantAgreementProfile.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{
  kind: 'agreement' | 'opportunity'
  organizationId: string
  contextId?: string
  agencyId?: string
  categoryId?: string
}>()
const { t, locale, portalPath } = usePortalLocale()
const route = useRoute()
const subjectLabel = useApplicantSubjectLabels()
const { data, status, load } = useApplicantResource(catalogueApi(props.organizationId, props.kind), publicationsSchema)
const record = computed(() => {
  const matches = data.value?.filter(item => item.link.contextId === props.contextId && (!props.agencyId || item.agencyId === props.agencyId))
  return matches?.length === 1 ? matches[0] : undefined
})
const otherForms = computed(() => record.value?.bundles.find(bundle => bundle.subject === 'agreement')?.forms ?? [])
const categories = computed(() => record.value?.otherFormCategories ?? [])
const category = computed(() => categories.value.find(item => item.id === props.categoryId))
const uncategorized = computed(() => otherForms.value.filter(form => !form.otherForm?.category))
const categoryForms = computed(() => otherForms.value.filter(form => form.otherForm?.category?.id === props.categoryId))
const workBundles = computed(() => record.value?.bundles.filter(bundle => bundle.subject !== 'agreement') ?? [])
const title = computed(() => props.kind === 'agreement' ? t('Agreements', 'Ententes') : t('Funding opportunities', 'Occasions de financement'))
const date = (value: string) => new Date(value).toLocaleDateString(locale.value, { dateStyle: 'long' })
const query = (publication: ApplicantPublication) => ({ organization: props.organizationId, agency: publication.agencyId })
const agreementNav = computed(() => {
  if (!record.value) return []
  const publication = record.value
  return [
    { label: t('Profile', 'Profil'), to: portalPath(recordPath(publication), query(publication)), current: !props.categoryId },
    ...workBundles.value.map(bundle => ({
      label: subjectLabel(bundle.subject), to: portalPath(bundlePath(publication, bundle), query(publication)),
    })),
  ]
})
const fundingBack = computed(() => {
  const { agency: _agency, section: _section, ...browseQuery } = route.query
  const target = portalPath('/funding', { organization: props.organizationId })
  return { ...target, query: { ...browseQuery, ...target.query } }
})
const summary = computed(() => ({ id: 'summary', title: t('Summary', 'Résumé') }))
const sections = computed(() => [
  summary.value,
  { id: 'eligibility', title: t('Eligibility', 'Admissibilité') },
  { id: 'objectives', title: t('Objectives', 'Objectifs') },
  { id: 'dates', title: t('Dates', 'Dates') },
  { id: 'how-to-apply', title: t('How to apply', 'Comment présenter une demande') },
  { id: 'support', title: t('Supporting information', 'Renseignements à l’appui') },
])
const information = computed(() => record.value?.context.information)
const maximumFunding = computed(() => information.value?.maximumCents === undefined ? undefined
  : new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD' }).format(information.value.maximumCents / 100))
const section = computed(() => sections.value.find(item => item.id === route.query.section) ?? summary.value)
</script>

<template>
  <NuxtLink v-if="record && kind === 'opportunity'" class="funding-back" :to="fundingBack">{{ t('Back to funding opportunities', 'Retour aux occasions de financement') }}</NuxtLink>
  <DemoPageHeading v-if="kind !== 'agreement' || !record || status !== 'ready'"
    :title="record?.context.title[locale] ?? title"
    :description="kind === 'agreement' && !contextId
      ? t('Search your agreements and find their program and funding details.', 'Recherchez vos ententes et consultez leur programme et leur financement.')
      : undefined" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <template v-else-if="record && kind === 'opportunity'">
    <div class="funding-intro">
      <div>
        <p v-if="information?.summary">{{ information.summary[locale] }}</p>
        <p class="funding-date"><strong>{{ t('Opens', 'Ouverture') }}</strong> <time :datetime="record.context.opensAt">{{ date(record.context.opensAt) }}</time></p>
        <p class="funding-date"><strong>{{ t('Closes', 'Clôture') }}</strong> <time :datetime="record.context.closesAt">{{ date(record.context.closesAt) }}</time></p>
        <NuxtLink v-if="record.hasSharedApplications || workBundles.length" class="funding-primary"
          :to="portalPath(recordPath(record) + '/apply', query(record))">{{ workBundles.length
            ? t('Funding application', 'Demande de financement') : t('Applications', 'Demandes') }}</NuxtLink>
      </div>
      <aside>
        <h2>{{ t('Funding at a glance', 'Le financement en bref') }}</h2>
        <p v-if="maximumFunding">{{ maximumFunding }}</p>
        <NuxtLink :to="portalPath('/funding/applications', { organization: organizationId })">{{ t('Your applications', 'Vos demandes') }}</NuxtLink>
      </aside>
    </div>
    <nav class="funding-tabs funding-detail-tabs" :aria-label="t('Opportunity information', 'Renseignements sur l’occasion')">
      <NuxtLink v-for="item in sections" :key="item.id" :to="{ query: { ...route.query, section: item.id === 'summary' ? undefined : item.id } }"
        :aria-current="section.id === item.id ? 'page' : undefined">{{ item.title }}</NuxtLink>
    </nav>
    <section class="funding-detail-panel">
      <h2>{{ section.title }}</h2>
      <dl v-if="section.id === 'dates'" class="funding-facts">
        <div><dt>{{ t('Opens', 'Ouverture') }}</dt><dd>{{ date(record.context.opensAt) }}</dd></div>
        <div><dt>{{ t('Closes', 'Clôture') }}</dt><dd>{{ date(record.context.closesAt) }}</dd></div>
      </dl>
      <NuxtLink v-else-if="section.id === 'how-to-apply' && (workBundles.length || record.hasSharedApplications)"
        :to="portalPath(recordPath(record) + '/apply', query(record))">{{ t('Open applications', 'Ouvrir les demandes') }}</NuxtLink>
      <p v-else-if="section.id === 'how-to-apply'">{{ t('Applications are unavailable.', 'Les demandes ne sont pas disponibles.') }}</p>
      <ul v-else-if="section.id === 'eligibility' && information?.applicants?.length">
        <li v-for="applicant in information.applicants" :key="applicant.id">{{ applicant.title[locale] }}</li>
      </ul>
      <ul v-else-if="section.id === 'objectives' && information?.objectives?.length">
        <li v-for="(objective, index) in information.objectives" :key="index">{{ objective[locale] }}</li>
      </ul>
      <p v-else-if="section.id === 'support' && information?.support">{{ information.support[locale] }}</p>
      <p v-else-if="section.id !== 'summary'">{{ t('The funding organization has not provided this information.', 'L’organisme de financement n’a pas fourni ces renseignements.') }}</p>
      <p v-else-if="information?.summary">{{ information.summary[locale] }}</p>
      <ul v-else-if="workBundles.length" class="applicant-results">
        <template v-for="bundle in workBundles" :key="bundle.subject">
          <li v-for="form in bundle.forms" :key="form.formId">{{ form.definition.title[locale] }}</li>
        </template>
      </ul>
      <p v-else>{{ t('The funding organization has not provided a summary.', 'L’organisme de financement n’a pas fourni de résumé.') }}</p>
    </section>
  </template>
  <template v-else-if="record">
    <div class="agreement-workspace">
      <div class="workspace-heading">
        <DemoPageHeading :title="category?.title[locale] ?? record.context.title[locale]"
          :description="category ? record.context.title[locale] : undefined" />
        <gcds-text v-if="!category" size="small" text-role="secondary">
          {{ record.context.agreementNumber ?? displayRecordId('agreement', record.link.contextId) }}
        </gcds-text>
      </div>
      <PortalAgreementWorkNav class="workspace-navigation" :label="t('Agreement navigation', 'Navigation de l’entente')" :items="agreementNav">
        <gcds-details v-if="otherForms.length || categories.length" :open="Boolean(categoryId)" :lang="locale"
          :details-title="t('Other forms', 'Autres formulaires')">
          <ul class="applicant-results">
            <li v-for="item in categories" :key="item.id">
              <NuxtLink :to="portalPath(agreementCategoryPath(record, item.id), query(record))"
                :aria-current="item.id === categoryId ? 'page' : undefined">{{ item.title[locale] }}</NuxtLink>
            </li>
            <li v-for="form in uncategorized" :key="form.formId">
              <NuxtLink :to="portalPath(agreementFormPath(record, form.formId), query(record))">{{ form.definition.title[locale] }}</NuxtLink>
            </li>
          </ul>
        </gcds-details>
      </PortalAgreementWorkNav>
      <div v-if="categoryId" class="workspace-body">
        <ul v-if="categoryForms.length" class="applicant-results">
          <li v-for="form in categoryForms" :key="form.formId">
            <NuxtLink :to="portalPath(agreementFormPath(record, form.formId), query(record))">{{ form.definition.title[locale] }}</NuxtLink>
          </li>
        </ul>
        <p v-else>{{ t('No forms are available in this category.', 'Aucun formulaire n’est disponible dans cette catégorie.') }}</p>
      </div>
      <ApplicantAgreementProfile v-else class="workspace-body" :publication="record" />
    </div>
  </template>
  <template v-else-if="contextId">
    <ApplicantResourceNotice state="unavailable" />
    <NuxtLink :to="portalPath(kind === 'agreement' ? '/agreements' : '/funding', { organization: organizationId })">{{ title }}</NuxtLink>
  </template>
  <ApplicantCatalogueList v-else :items="data ?? []" :kind="kind" :organization-id="organizationId" />
</template>

<style scoped>
.applicant-results { display: grid; gap: var(--gcds-spacing-200); }
.applicant-results a { display: inline-flex; align-items: center; min-height: 44px; }
.agreement-workspace {
  display: grid;
  grid-template-columns: minmax(11rem, 23.2%) minmax(0, 1fr);
  column-gap: 2.25rem;
  row-gap: var(--gcds-spacing-300);
}
.workspace-heading, .workspace-body { min-width: 0; }
@media (width >= 48em) {
  .workspace-heading { grid-area: 1 / 2; }
  .workspace-navigation { grid-area: 1 / 1 / span 2; }
  .workspace-body { grid-area: 2 / 2; }
}
@media (width < 48em) { .agreement-workspace { grid-template-columns: minmax(0, 1fr); } }
</style>

<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import { agreementCategoryPath, agreementFormPath, catalogueApi, agreementParentBreadcrumb, publicationsSchema, recordPath, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'
import { listingAmounts } from '~/domain/opportunity-listing'
import { opportunityDate, opportunityState, opportunityStatus } from '../../../../shared/opportunityFilters'
import { useOpportunityClock } from '../../../../shared/useOpportunityClock'
import FundingTabs from '../../../../shared/components/FundingTabs.vue'
import ApplicantAgreementProfile from './ApplicantAgreementProfile.vue'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{
  kind: 'agreement' | 'opportunity'
  organizationId: string
  contextId?: string
  agencyId?: string
  categoryId?: string
  standalone?: boolean
  section?: 'claims' | 'forecasts' | 'communications' | 'revisions' | 'budget-submissions'
}>()
const { t, locale, portalPath } = usePortalLocale()
const route = useRoute()
const agreementNavigation = useTemplateRef<HTMLElement>('agreementNavigation')
onBeforeUnmount(() => {
  const drawer = agreementNavigation.value?.shadowRoot?.querySelector('gcds-nav-group.gcds-mobile-nav[open]')
  if (drawer && 'toggleNav' in drawer && typeof drawer.toggleNav === 'function') void drawer.toggleNav()
})
const subjectLabel = useApplicantSubjectLabels()
const { data, status, load } = useApplicantResource(catalogueApi(props.organizationId, props.kind), publicationsSchema)
const catalogueItems = computed(() => (data.value ?? []).map(item => {
  const target = portalPath(recordPath(item), { organization: props.organizationId, agency: item.agencyId })
  return {
    id: item.contextId, agencyId: item.agencyId, context: { ...item.context, intakePaused: item.intakePaused }, reference: item.context.businessReference,
    to: { ...target, query: { ...route.query, ...target.query } },
  }
}))
const record = computed(() => {
  const matches = data.value?.filter(item => item.contextId === props.contextId && (!props.agencyId || item.agencyId === props.agencyId))
  return matches?.length === 1 ? matches[0] : undefined
})
const parentBreadcrumb = inject(agreementParentBreadcrumb)
if (props.kind === 'agreement' && props.contextId && parentBreadcrumb) {
  watch(record, value => { parentBreadcrumb.value = value }, { immediate: true })
  onScopeDispose(() => { parentBreadcrumb.value = undefined })
}
const otherForms = computed(() => record.value?.bundles.find(bundle => bundle.subject === 'agreement')?.forms ?? [])
const categories = computed(() => record.value?.otherFormCategories ?? [])
const category = computed(() => categories.value.find(item => item.id === props.categoryId))
const uncategorized = computed(() => otherForms.value.filter(form => !form.otherForm?.category))
const categoryForms = computed(() => otherForms.value.filter(form => form.otherForm?.category?.id === props.categoryId))
const workBundles = computed(() => record.value?.bundles.filter(bundle => bundle.subject !== 'agreement') ?? [])
const title = computed(() => props.kind === 'agreement' ? t('Agreements', 'Ententes') : t('Funding opportunities', 'Occasions de financement'))
const date = (value: string) => opportunityDate(value, locale.value)
const query = (publication: ApplicantPublication) => ({ organization: props.organizationId, agency: publication.agencyId })
const agreementSections = computed(() => [
  { path: '', label: t('Profile', 'Profil') },
  { path: 'claims', label: subjectLabel('claim') },
  { path: 'forecasts', label: subjectLabel('forecast') },
  { path: 'communications', label: t('Communications', 'Communications') },
  { path: 'revisions', label: t('Revisions', 'Révisions') },
  { path: 'budget-submissions', label: t('Budget submissions', 'Soumissions budgétaires') },
])
const agreementNav = computed(() => {
  const publication = record.value
  if (!publication) return []
  const root = recordPath(publication)
  return agreementSections.value.map(({ path, label }) => ({
    label, to: portalPath(path ? root + '/' + path : root, query(publication)),
    current: !props.categoryId && path === (props.section ?? ''),
  }))
})
const sectionLabel = computed(() => agreementSections.value.find(item => item.path === props.section)?.label)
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
const amounts = computed(() => listingAmounts(information.value, locale.value))
const now = useOpportunityClock(() => props.kind === 'opportunity' && record.value ? [record.value] : [])
const intake = computed(() => {
  const item = record.value
  if (!item) return 'unavailable'
  return opportunityState({ ...item.context, intakePaused: item.intakePaused }, now.value)
})
const availability = computed(() => opportunityStatus(intake.value, locale.value))
const application = computed(() => {
  const item = record.value
  if (item && intake.value === 'open' && workBundles.value.some(bundle => bundle.subject === 'application')) {
    return portalPath(recordPath(item) + '/apply', query(item))
  }
})
const fundingSection = computed(() => sections.value.find(item => item.id === route.query.section) ?? summary.value)
const fundingTabs = computed(() => sections.value.map(item => ({
  id: item.id, label: item.title,
  to: { query: { ...route.query, section: item.id === 'summary' ? undefined : item.id } },
})))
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
        <p v-if="availability"><strong>{{ availability }}</strong></p>
        <p v-if="intake === 'paused'">{{ t('You can view saved applications and receipts, but cannot edit or submit while applications are paused.', 'Vous pouvez consulter vos demandes enregistrées et vos reçus, mais vous ne pouvez pas modifier ni soumettre de demande pendant la suspension.') }}</p>
        <NuxtLink v-if="application" class="funding-primary" :to="application">{{ t('Funding application', 'Demande de financement') }}</NuxtLink>
      </div>
      <aside>
        <h2>{{ t('Funding at a glance', 'Le financement en bref') }}</h2>
        <p v-if="amounts.maximum">{{ amounts.maximum }}</p>
        <NuxtLink :to="portalPath('/funding/applications', { organization: organizationId })">{{ t('Your applications', 'Vos demandes') }}</NuxtLink>
      </aside>
    </div>
    <FundingTabs :label="t('Opportunity information', 'Renseignements sur l’occasion')" :items="fundingTabs" :current="fundingSection.id">
      <h2>{{ fundingSection.title }}</h2>
      <template v-if="fundingSection.id === 'summary'">
        <p v-if="information?.summary">{{ information.summary[locale] }}</p>
        <p v-else>{{ t('The funding organization has not provided a summary.', 'L’organisme de financement n’a pas fourni de résumé.') }}</p>
        <p v-if="information?.description" class="guidance">{{ information.description[locale] }}</p>
        <dl v-if="record.context.businessReference || information?.funder || amounts.total || amounts.minimum || amounts.maximum" class="funding-facts">
          <div v-if="record.context.businessReference"><dt>{{ t('Reference', 'Référence') }}</dt><dd>{{ record.context.businessReference }}</dd></div>
          <div v-if="information?.funder"><dt>{{ t('Funding organization', 'Organisme de financement') }}</dt><dd>{{ information.funder.title[locale] }}</dd></div>
          <div v-if="amounts.total"><dt>{{ t('Total funding available', 'Financement total disponible') }}</dt><dd>{{ amounts.total }}</dd></div>
          <div v-if="amounts.minimum"><dt>{{ t('Minimum per application', 'Minimum par demande') }}</dt><dd>{{ amounts.minimum }}</dd></div>
          <div v-if="amounts.maximum"><dt>{{ t('Maximum per application', 'Maximum par demande') }}</dt><dd>{{ amounts.maximum }}</dd></div>
        </dl>
      </template>
      <template v-else-if="fundingSection.id === 'eligibility' && (information?.eligibility || information?.applicants?.length || information?.regions?.length)">
        <p v-if="information.eligibility" class="guidance">{{ information.eligibility[locale] }}</p>
        <template v-if="information.applicants?.length">
          <h3>{{ t('Who can apply', 'Qui peut présenter une demande') }}</h3>
          <ul><li v-for="applicant in information.applicants" :key="applicant.id">{{ applicant.title[locale] }}</li></ul>
        </template>
        <template v-if="information.regions?.length">
          <h3>{{ t('Location', 'Lieu') }}</h3>
          <ul><li v-for="region in information.regions" :key="region.id">{{ region.title[locale] }}</li></ul>
        </template>
      </template>
      <ul v-else-if="fundingSection.id === 'objectives' && information?.objectives?.length">
        <li v-for="(objective, index) in information.objectives" :key="index">{{ objective[locale] }}</li>
      </ul>
      <template v-else-if="fundingSection.id === 'dates'">
        <dl class="funding-facts">
          <div><dt>{{ t('Opens', 'Ouverture') }}</dt><dd>{{ date(record.context.opensAt) }}</dd></div>
          <div><dt>{{ t('Closes', 'Clôture') }}</dt><dd>{{ date(record.context.closesAt) }}</dd></div>
        </dl>
        <p v-if="information?.relevantDates" class="guidance">{{ information.relevantDates[locale] }}</p>
      </template>
      <template v-else-if="fundingSection.id === 'how-to-apply'">
        <p v-if="information?.instructions" class="guidance">{{ information.instructions[locale] }}</p>
        <ul v-if="information?.links?.length">
          <li v-for="(link, index) in information.links" :key="index"><gcds-link :lang="locale" :href="link.url">{{ link.label[locale] }}</gcds-link></li>
        </ul>
        <p v-if="record.context.supportEmail" class="guidance">
          {{ t('Contact', 'Contact') }}
          <gcds-link :lang="locale" :href="'mailto:' + record.context.supportEmail">{{ record.context.supportEmail }}</gcds-link>
        </p>
        <ol v-if="workBundles.length" class="applicant-results">
          <template v-for="bundle in workBundles" :key="bundle.subject">
            <li v-for="form in bundle.forms" :key="form.formId">{{ form.definition.title[locale] }}</li>
          </template>
        </ol>
        <NuxtLink v-if="application" :to="application">{{ t('Open applications', 'Ouvrir les demandes') }}</NuxtLink>
        <p v-else>{{ availability ?? t('Applications are unavailable.', 'Les demandes ne sont pas disponibles.') }}</p>
      </template>
      <p v-else-if="fundingSection.id === 'support' && information?.support" class="guidance">{{ information.support[locale] }}</p>
      <p v-else-if="fundingSection.id === 'support' && information?.supportSkipped">{{ t('There is no additional supporting information.', 'Il n’y a aucun renseignement supplémentaire à l’appui.') }}</p>
      <p v-else>{{ t('The funding organization has not provided this information.', 'L’organisme de financement n’a pas fourni ces renseignements.') }}</p>
    </FundingTabs>
  </template>
  <template v-else-if="record">
    <slot v-if="standalone" :record="record" />
    <div v-else class="agreement-workspace" :class="{ 'agreement-workspace-section': section }">
      <div v-if="!section" class="workspace-heading">
        <DemoPageHeading :title="category?.title[locale] ?? record.context.title[locale]"
          :description="category ? record.context.title[locale] : undefined" />
        <gcds-text v-if="!category" size="small" text-role="secondary">
          {{ record.context.agreementNumber ?? displayRecordId('agreement', record.contextId) }}
        </gcds-text>
      </div>
      <gcds-side-nav ref="agreementNavigation" class="workspace-navigation" :label="t('Agreement navigation', 'Navigation de l’entente')" :lang="locale">
        <NuxtLink v-for="item in agreementNav" :key="item.label" :to="item.to" custom v-slot="{ href, navigate }">
          <gcds-nav-link :href="href" :current="item.current" @click="navigate">{{ item.label }}</gcds-nav-link>
        </NuxtLink>
        <gcds-nav-group v-if="otherForms.length || categories.length" :open="Boolean(categoryId)"
          :menu-label="t('Other forms', 'Autres formulaires')" :open-trigger="t('Other forms', 'Autres formulaires')">
          <NuxtLink v-for="item in categories" :key="item.id" :to="portalPath(agreementCategoryPath(record, item.id), query(record))"
            custom v-slot="{ href, navigate }">
            <gcds-nav-link :href="href" :current="item.id === categoryId" @click="navigate">{{ item.title[locale] }}</gcds-nav-link>
          </NuxtLink>
          <NuxtLink v-for="form in uncategorized" :key="form.formId" :to="portalPath(agreementFormPath(record, form.formId), query(record))"
            custom v-slot="{ href, navigate }">
            <gcds-nav-link :href="href" @click="navigate">{{ form.definition.title[locale] }}</gcds-nav-link>
          </NuxtLink>
        </gcds-nav-group>
      </gcds-side-nav>
      <section v-if="section" class="workspace-body">
        <slot :record="record">
          <DemoPageHeading :title="sectionLabel ?? record.context.title[locale]" :description="record.context.title[locale]" />
          <p>{{ t('Not implemented.', 'Non implémenté.') }}</p>
        </slot>
      </section>
      <div v-else-if="categoryId" class="workspace-body">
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
  <FundingCatalogueList v-else :items="catalogueItems" :kind="kind" :locale="locale" />
</template>

<style scoped>
.applicant-results { display: grid; gap: var(--gcds-spacing-200); }
.guidance { white-space: pre-line; }
.guidance, .funding-intro, .funding-facts dd { overflow-wrap: anywhere; }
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
  .agreement-workspace-section .workspace-body { grid-area: 1 / 2 / span 2; }
}
@media (width < 48em) { .agreement-workspace { grid-template-columns: minmax(0, 1fr); } }
</style>

<script setup lang="ts">
import { agreementCategoryPath, agreementFormPath, bundlePath, catalogueApi, publicationsSchema, recordPath, useApplicantSubjectLabels } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'
import ApplicantResourceNotice from './ApplicantResourceNotice.vue'

const props = defineProps<{
  kind: 'agreement' | 'opportunity'
  organizationId: string
  organizationName: string
  contextId?: string
  agencyId?: string
  categoryId?: string
}>()
const { t, locale, portalPath } = usePortalLocale()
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
</script>

<template>
  <DemoPageHeading :title="category?.title[locale] ?? record?.context.title[locale] ?? title" :description="category && record ? record.context.title[locale] : organizationName" />
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <template v-else-if="record">
    <div class="agreement-layout">
      <nav v-if="kind === 'agreement'" :aria-label="t('Agreement navigation', 'Navigation de l’entente')">
        <NuxtLink :to="portalPath(recordPath(record), query(record))">{{ t('Agreement overview', 'Aperçu de l’entente') }}</NuxtLink>
        <ul v-if="workBundles.length" class="applicant-results">
          <li v-for="bundle in workBundles" :key="bundle.subject">
            <NuxtLink :to="portalPath(bundlePath(record, bundle), query(record))">{{ subjectLabel(bundle.subject) }}</NuxtLink>
          </li>
        </ul>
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
      </nav>
      <div v-if="categoryId">
        <ul v-if="categoryForms.length" class="applicant-results">
          <li v-for="form in categoryForms" :key="form.formId">
            <NuxtLink :to="portalPath(agreementFormPath(record, form.formId), query(record))">{{ form.definition.title[locale] }}</NuxtLink>
          </li>
        </ul>
        <p v-else>{{ t('No forms are available in this category.', 'Aucun formulaire n’est disponible dans cette catégorie.') }}</p>
      </div>
      <div v-else>
        <dl>
          <dt>{{ t('Opens', 'Ouverture') }}</dt>
          <dd><time :datetime="record.context.opensAt">{{ date(record.context.opensAt) }}</time></dd>
          <dt>{{ t('Closes', 'Clôture') }}</dt>
          <dd><time :datetime="record.context.closesAt">{{ date(record.context.closesAt) }}</time></dd>
        </dl>
        <template v-if="kind === 'opportunity'">
          <gcds-heading tag="h2">{{ t('Forms and submissions', 'Formulaires et soumissions') }}</gcds-heading>
          <ul class="applicant-results">
            <li v-if="record.hasSharedApplications && !workBundles.length">
              <NuxtLink :to="portalPath(recordPath(record) + '/apply', query(record))">{{ t('Applications', 'Demandes') }}</NuxtLink>
            </li>
            <li v-for="bundle in workBundles" :key="bundle.subject">
              <NuxtLink :to="portalPath(bundlePath(record, bundle), query(record))">{{ subjectLabel(bundle.subject) }}</NuxtLink>
              <ul><li v-for="form in bundle.forms" :key="form.formId">{{ form.definition.title[locale] }}</li></ul>
            </li>
          </ul>
        </template>
      </div>
    </div>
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
.agreement-layout { display: grid; gap: var(--gcds-spacing-300); }
.agreement-layout nav > a { display: inline-flex; align-items: center; min-height: 44px; }
@media (min-width: 48rem) {
  .agreement-layout:has(nav) { grid-template-columns: minmax(12rem, 1fr) minmax(0, 3fr); }
}
dd { margin-inline-start: 0; margin-block-end: var(--gcds-spacing-200); }
</style>

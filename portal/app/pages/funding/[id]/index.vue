<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { designedFormDemoDate, designedFormOrganization, designedOrganizationTypes } from '~/fixtures/designed-forms'
import { designedAvailability } from '~/domain/designed-funding'
import { applicantTypes, fundingForm, fundingOpportunities } from '~/fixtures/funding'

import { opportunityPreview } from '~/preview/funding'

definePageMeta({ designPreview: { options: opportunityPreview } })

const { selected: preview } = usePortalPreview()
const denied = computed(() => preview.value?.id === 'access-required')
const closedWithoutApplication = computed(() => preview.value?.id === 'closed-no-application')
const route = useRoute()
const { locale, t, portalPath, facts, browseQuery, date } = useFundingDisplay()
const { person } = usePortalDemo()
const { applications, loaded } = useFundingApplications()
const opportunity = computed(() => {
  const item = preview.value?.id === 'unavailable' ? undefined : fundingOpportunities.find(item => item.id === readRouteId('opportunity', route.params.id))
  return item && closedWithoutApplication.value ? { ...item, closed: true } : item
})
const application = computed(() => closedWithoutApplication.value ? undefined : applications.value.find(item => item.opportunityId === opportunity.value?.id))
const definition = computed(() => opportunity.value ? application.value?.definition ?? fundingForm(opportunity.value.id) : undefined)
const designer = computed(() => definition.value?.designer)
const availability = computed(() => definition.value ? designedAvailability(definition.value, person.value.id) : 'available')
const organization = computed(() => designedFormOrganization(person.value.id))
const unavailableReason = computed(() => ({
  available: '',
  upcoming: t('This form has not opened for submissions yet.', 'Ce formulaire n’accepte pas encore les soumissions.'),
  closed: t('This form has closed for submissions.', 'Ce formulaire n’accepte plus les soumissions.'),
  ineligible: t('The selected demo organization does not meet the audience rules for this form.', 'L’organisation de démonstration sélectionnée ne répond pas aux critères de ce formulaire.')
}[availability.value]))
const section = computed(() => ['eligibility', 'objectives', 'dates', 'how-to-apply', 'support'].find(key => route.query.section === key) ?? 'summary')
const sections = computed<[string, string][]>(() => [
  ['summary', t('Summary', 'Résumé')],
  ['eligibility', t('Eligibility', 'Admissibilité')],
  ['objectives', t('Objectives', 'Objectifs')],
  ['dates', t('Dates', 'Dates')],
  ['how-to-apply', t('How to apply', 'Comment présenter une demande')],
  ['support', t('Supporting information', 'Renseignements à l’appui')]
])
const missing = computed(() => t('Funding opportunity unavailable', 'Occasion de financement indisponible'))
useHead(() => ({ title: opportunity.value?.title[locale.value] ?? missing.value }))
</script>

<template>
  <NuxtLink class="funding-back" :to="portalPath('/funding', browseQuery)">{{ t('Back to funding opportunities', 'Retour aux occasions de financement') }}</NuxtLink>
  <template v-if="opportunity">
    <DemoPageHeading :title="opportunity.title[locale]" />
    <div class="funding-intro">
      <div>
        <p>{{ opportunity.description[locale] }}</p>
        <p v-for="[label, value] in facts(opportunity).slice(-2)" :key="label" class="funding-date"><strong>{{ label }}</strong> {{ value }}</p>
        <p v-if="opportunity.closed"><strong>{{ t('This opportunity is closed.', 'Cette occasion est fermée.') }}</strong> {{ t('Existing applications are still available to view.', 'Vous pouvez toujours consulter les demandes existantes.') }}</p>
        <template v-if="designer">
          <p>{{ t('Simulated applicant organization', 'Organisation demanderesse simulée') }} · {{ organization.name[locale] }} · {{ designedOrganizationTypes[organization.type][locale] }}</p>
          <p>{{ t('Demo date', 'Date de démonstration') }} · {{ date(designedFormDemoDate) }}</p>
          <p v-if="unavailableReason">{{ unavailableReason }}</p>
        </template>
        <gcds-notice v-if="denied" notice-role="info" notice-title-tag="h2" :lang="locale" :notice-title="t('Application permission required', 'Autorisation de présenter une demande requise')">
          <p>{{ t('Ask your organization administrator for permission to apply.', 'Demandez à l’administrateur de votre organisation l’autorisation de présenter une demande.') }}</p>
        </gcds-notice>
        <NuxtLink v-else-if="loaded && (application || (!opportunity.closed && availability === 'available'))" v-slot="{ href, navigate }" :to="portalPath(`/funding/${opportunity.id}/apply`, browseQuery)" custom>
          <gcds-button class="funding-primary" type="link" :href="href" :lang="locale" @click="navigate">
            {{ application?.submittedAt || opportunity.closed || availability !== 'available' ? t('View application', 'Consulter la demande') : application ? t('Continue application', 'Poursuivre la demande') : t('Start new application', 'Commencer une demande') }}
          </gcds-button>
        </NuxtLink>
      </div>
      <aside>
        <h2>{{ t('Funding at a glance', 'Le financement en bref') }}</h2>
        <p>{{ facts(opportunity)[3]?.[1] }}</p>
        <NuxtLink :to="portalPath('/funding/applications')">{{ t('Your applications', 'Vos demandes') }}</NuxtLink>
      </aside>
    </div>
    <nav class="funding-tabs funding-detail-tabs" :aria-label="t('Opportunity information', 'Renseignements sur l’occasion')">
      <NuxtLink v-for="[key, label] in sections" :key="key" :to="portalPath(`/funding/${opportunity.id}`, { ...browseQuery, section: key, ...(preview ? { preview: preview.id } : {}) })" :aria-current="section === key ? 'page' : undefined">{{ label }}</NuxtLink>
    </nav>
    <section class="funding-detail-panel">
      <h2>{{ sections.find(([key]) => section === key)?.[1] }}</h2>
      <template v-if="section === 'summary'">
        <p>{{ opportunity.description[locale] }}</p>
        <p>{{ facts(opportunity)[3]?.[1] }}</p>
      </template>
      <ul v-else-if="section === 'eligibility'">
        <li v-for="type in opportunity.applicants" :key="type">{{ applicantTypes[type][locale] }}</li>
      </ul>
      <ul v-else-if="section === 'objectives'"><li v-for="objective in opportunity.objectives" :key="objective.en">{{ objective[locale] }}</li></ul>
      <dl v-else-if="section === 'dates'" class="funding-facts"><div v-for="[label, value] in facts(opportunity).slice(-2)" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div></dl>
      <template v-else-if="section === 'how-to-apply'">
        <p v-if="opportunity.closed || availability !== 'available'">{{ t('This opportunity is not accepting applications from your organization.', 'Cette occasion n’accepte pas les demandes de votre organisation.') }}</p>
        <ol v-else>
          <li>{{ t('Complete the project proposal.', 'Remplissez la proposition de projet.') }} ({{ fundingForm(opportunity.id).title[locale] }})</li>
          <li>{{ t('Review your answers and submit the simulated application.', 'Vérifiez vos réponses et soumettez la demande simulée.') }}</li>
        </ol>
      </template>
      <p v-else>{{ t('Prepare your project summary, planned start date and requested amount. You can include fictional supporting documents in the demo.', 'Préparez le résumé du projet, la date de début prévue et le montant demandé. Vous pouvez joindre des documents fictifs à la démonstration.') }}</p>
    </section>
  </template>
  <DemoPageHeading v-else :title="missing" />
</template>

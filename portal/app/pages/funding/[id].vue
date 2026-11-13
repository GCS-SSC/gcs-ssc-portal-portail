<script setup lang="ts">
import { formatMoney } from '../../domain/money'
const portal = usePortal()
const route = useRoute()
const { locale, localize, localePath } = useLocale()
const id = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
const opportunity = computed(() => portal.getOpportunity(id.value))
const applications = computed(() => portal.bundles.value.filter(bundle => bundle.context.kind === 'application' && bundle.context.opportunityId === id.value))
const draft = computed(() => applications.value.find(bundle => bundle.status === 'draft'))
const template = computed(() => portal.state.value.templates.find(record => record.id === opportunity.value?.templateId))
const canStart = computed(() => opportunity.value && !opportunity.value.closed && portal.can({ subjectId: opportunity.value.subjectId, context: { kind: 'application', opportunityId: opportunity.value.id } }, 'create'))
function path(destination: string) { return localePath(`${destination}?organization=${portal.organization.value?.id ?? ''}`) }
function date(value: string) { return new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value)) }
const startFailed = ref(false)
watch(id, () => { startFailed.value = false })
async function start() {
  const record = opportunity.value
  if (!record) return
  const bundle = portal.createDraft({ templateId: record.templateId, context: { kind: 'application', opportunityId: record.id } })
  startFailed.value = !bundle
  if (bundle) await navigateTo(path(`/submissions/${bundle.id}`))
}
</script>

<template>
  <div>
    <NuxtLink :to="path('/funding')">{{ locale === 'fr' ? 'Toutes les occasions de financement' : 'All funding opportunities' }}</NuxtLink>
    <gcds-error-message v-if="startFailed" message-id="application-draft-error" :lang="locale" role="alert">{{ locale === 'fr' ? 'Le brouillon n’a pas été créé. Vérifiez votre organisation et vos autorisations, puis réessayez.' : 'The draft could not be created. Check your organization and permissions, then try again.' }}</gcds-error-message>
    <template v-if="opportunity">
      <p class="metadata opportunity-status">{{ opportunity.closed ? (locale === 'fr' ? 'Fermée' : 'Closed') : (locale === 'fr' ? 'Ouverte aux demandes' : 'Open for applications') }}</p>
      <h1 class="page-heading">{{ localize(opportunity.title) }}</h1>
      <p class="page-intro">{{ localize(opportunity.description) }}</p>
      <div class="opportunity-layout">
        <div class="opportunity-content">
      <section aria-labelledby="requirements-heading" class="funding-section">
        <h2 id="requirements-heading">{{ locale === 'fr' ? 'Admissibilité et exigences' : 'Eligibility and requirements' }}</h2>
        <ul><li v-for="(requirement, index) in opportunity.requirements" :key="index">{{ localize(requirement) }}</li></ul>
      </section>
      <section v-if="template" aria-labelledby="forms-heading" class="funding-section">
        <h2 id="forms-heading">{{ opportunity.closed ? (locale === 'fr' ? 'Exigences de la demande' : 'Application requirements') : (locale === 'fr' ? 'Préparer votre demande' : 'Prepare your application') }}</h2>
        <p v-if="opportunity.closed">{{ locale === 'fr' ? 'Les demandes existantes utilisent ces formulaires. Leurs réponses et leur historique restent accessibles.' : 'Existing applications use these forms. Their answers and history remain available.' }}</p>
        <p v-else>{{ locale === 'fr' ? 'Remplissez ces formulaires dans l’ordre, puis révisez et soumettez la demande.' : 'Complete these forms in order, then review and submit.' }}</p>
        <ol><li v-for="form in template.forms" :key="form.id">{{ localize(form.title) }}</li></ol>

      </section>
        </div>
        <aside class="opportunity-action" :aria-label="opportunity.closed ? (locale === 'fr' ? 'Détails de l’occasion' : 'Opportunity details') : (locale === 'fr' ? 'Présenter une demande' : 'Apply for funding')">
      <dl class="funding-summary detail-list">
        <div><dt>{{ locale === 'fr' ? 'Date limite' : 'Application deadline' }}</dt><dd>{{ date(opportunity.deadline) }}</dd></div>
      </dl>
      <gcds-notice v-if="opportunity.closed" class="feedback-notice" notice-role="info" :notice-title="locale === 'fr' ? 'Période de réception terminée' : 'Applications closed'" notice-title-tag="h2" :lang="locale">{{ locale === 'fr' ? 'Cette occasion est fermée. Vous pouvez consulter les demandes existantes et les brouillons, mais aucune nouvelle demande ne peut être créée ou soumise.' : 'This opportunity is closed. You can read existing applications and drafts, but cannot create or submit an application.' }}</gcds-notice>
        <div class="form-actions">
          <NuxtLink v-if="draft" class="continue-link" :to="path(`/submissions/${draft.id}`)">{{ opportunity.closed ? (locale === 'fr' ? 'Consulter le brouillon' : 'View draft') : (locale === 'fr' ? 'Continuer la demande' : 'Continue application') }}</NuxtLink>
          <gcds-button v-else-if="canStart" :lang="locale" @gcdsClick="start">{{ locale === 'fr' ? 'Commencer une demande' : 'Start application' }}</gcds-button>
          <p v-else-if="!opportunity.closed" class="metadata">{{ locale === 'fr' ? 'Pour commencer, un accès de contributeur ou de gestionnaire à ce sujet est requis, même pour les propriétaires et administrateurs.' : 'To start, you need a Contributor or Manager grant for this subject, even as an owner or administrator.' }}</p>
        </div>
      <dl class="funding-amount detail-list">
        <div><dt>{{ locale === 'fr' ? 'Financement maximal' : 'Maximum funding' }}</dt><dd>{{ formatMoney(opportunity.amount, locale) }}</dd></div>
      </dl>
        </aside>
      </div>
      <section aria-labelledby="history-heading" class="funding-section">
        <h2 id="history-heading">{{ locale === 'fr' ? 'Historique des demandes' : 'Application history' }}</h2>
        <DiscoveryBundleList v-if="applications.length" :bundles="applications" />
        <p v-else class="empty-state">{{ locale === 'fr' ? 'Aucune demande accessible pour cette organisation.' : 'No accessible applications for this organization.' }}</p>
      </section>
    </template>
    <div v-else class="empty-state"><h1>{{ locale === 'fr' ? 'Occasion introuvable' : 'Opportunity not found' }}</h1><p>{{ locale === 'fr' ? 'Choisissez une occasion dans le catalogue.' : 'Choose an opportunity from the catalogue.' }}</p></div>
  </div>
</template>

<style scoped>
.opportunity-status { margin-top: 2rem; }
.page-intro { max-inline-size: var(--gcds-text-character-limit); }
.opportunity-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(15rem, 1fr); gap: 3rem; align-items: start; }
.opportunity-content, .opportunity-action { min-width: 0; }
.opportunity-content .funding-section { max-inline-size: var(--gcds-text-character-limit); }
.opportunity-action { border-top: 4px solid #26374a; padding-top: 1rem; }
.funding-summary { margin: 0 0 1.5rem; }
.funding-amount { margin: 1.5rem 0 0; }
.funding-summary > div, .funding-amount > div { display: block; padding-block: .75rem; }
.form-actions > .metadata { margin-block: 0; max-inline-size: var(--gcds-text-character-limit); }
dt { color: #52575b; } dd { margin: .5rem 0 0; font-size: 1.3rem; font-weight: 600; }
.funding-section { margin-block: 2.5rem; }
li { margin-block: .5rem; }
.continue-link { display: inline-flex; align-items: center; min-block-size: 2.75rem; font-weight: 600; }
@media (max-width: 56rem) { .opportunity-layout { display: flex; flex-direction: column; gap: 1.5rem; } .opportunity-action { order: -1; width: 100%; } }
</style>

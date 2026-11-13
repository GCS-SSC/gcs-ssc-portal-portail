<script setup lang="ts">
import { formatMoney } from '../../domain/money'
const portal = usePortal()
const route = useRoute()
const { locale, localize, localePath } = useLocale()
const id = computed(() => typeof route.params.id === 'string' ? route.params.id : '')
const agreement = computed(() => portal.getAgreement(id.value))
async function focusSection() {
  await nextTick()
  const target = route.hash === '#forms-heading'
    ? document.getElementById('forms-heading')
    : route.hash ? null : document.getElementById('main-content')
  target?.focus({ preventScroll: true })
}
function refocusSection(event: MouseEvent, hash: string) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || route.hash !== hash) return
  const link = event.currentTarget
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
  void focusSection()
}
watch([() => route.hash, () => agreement.value?.id], focusSection, { flush: 'post' })
onMounted(focusSection)
const groups = computed(() => {
  const record = agreement.value
  if (!record) return []
  return portal.state.value.subjects.filter(subject => record.subjectIds.includes(subject.id) && portal.can({ subjectId: subject.id, context: { kind: 'agreement', agreementId: record.id } }, 'read')).map(subject => ({
    subject,
    templates: portal.state.value.templates.filter(template => record.templateIds.includes(template.id) && template.subjectId === subject.id),
    bundles: portal.bundles.value.filter(bundle => bundle.subjectId === subject.id && bundle.context.kind === 'agreement' && bundle.context.agreementId === record.id),
  }))
})
function path(destination: string) { return localePath(`${destination}?organization=${portal.organization.value?.id ?? ''}`) }
function accessLabel(subjectId: string) {
  const record = agreement.value
  const level = record ? portal.levelFor({ subjectId, context: { kind: 'agreement', agreementId: record.id } }) : null
  if (level === 'manager') return locale.value === 'fr' ? 'Gestionnaire · peut soumettre' : 'Manager · can submit'
  if (level === 'contributor') return locale.value === 'fr' ? 'Contributeur · peut préparer les brouillons' : 'Contributor · can prepare drafts'
  return locale.value === 'fr' ? 'Lecteur · lecture seule' : 'Viewer · read only'
}
const startFailed = ref(false)
watch(id, () => { startFailed.value = false })
async function start(templateId: string) {
  if (!agreement.value) return
  const bundle = portal.createDraft({ templateId, context: { kind: 'agreement', agreementId: agreement.value.id } })
  startFailed.value = !bundle
  if (bundle) await navigateTo(path(`/submissions/${bundle.id}`))
}
</script>

<template>
  <div>
    <NuxtLink :to="path('/agreements')">{{ locale === 'fr' ? 'Toutes les ententes' : 'All agreements' }}</NuxtLink>
    <gcds-error-message v-if="startFailed" message-id="agreement-draft-error" :lang="locale" role="alert">{{ locale === 'fr' ? 'Le brouillon n’a pas été créé. Vérifiez votre organisation et vos autorisations, puis réessayez.' : 'The draft could not be created. Check your organization and permissions, then try again.' }}</gcds-error-message>
    <template v-if="agreement">
      <p class="metadata record-reference">{{ agreement.reference }}</p>
      <h1 class="page-heading">{{ localize(agreement.title) }}</h1>
      <p class="agreement-section-link"><NuxtLink :to="{ path: route.path, query: route.query, hash: '#forms-heading' }" @click.capture="refocusSection($event, '#forms-heading')">{{ locale === 'fr' ? 'Formulaires et soumissions' : 'Forms and submissions' }}</NuxtLink></p>
      <p class="page-intro agreement-prose">{{ localize(agreement.description) }}</p>
      <section aria-labelledby="financial-heading" class="financial-summary">
        <h2 id="financial-heading" class="agreement-section-heading">{{ locale === 'fr' ? 'Contexte financier' : 'Financial context' }}</h2>
        <dl class="detail-list">
          <div><dt>{{ locale === 'fr' ? 'Valeur de l’entente' : 'Agreement value' }}</dt><dd>{{ formatMoney(agreement.value, locale) }}</dd></div>
          <div><dt>{{ locale === 'fr' ? 'Montant versé' : 'Amount paid' }}</dt><dd>{{ formatMoney(agreement.paid, locale) }}</dd></div>
        </dl>
      </section>
      <h2 id="forms-heading" class="agreement-section-heading" tabindex="-1">{{ locale === 'fr' ? 'Formulaires et soumissions par sujet' : 'Forms and submissions by subject' }}</h2>
      <p class="agreement-prose">{{ locale === 'fr' ? 'Seuls les sujets auxquels vous avez accès sont affichés. Tous les formulaires d’une soumission partagent le même sujet.' : 'Only subjects you can access are shown. All forms in a submission share one subject.' }}</p>
      <section v-for="group in groups" :key="group.subject.id" class="subject-section" :aria-labelledby="`subject-${group.subject.id}`">
        <h3 :id="`subject-${group.subject.id}`" class="agreement-subject-heading">{{ localize(group.subject.label) }}</h3>
        <p class="metadata">{{ locale === 'fr' ? 'Votre accès à ce sujet pour cette entente' : 'Your access to this subject for this agreement' }}: {{ accessLabel(group.subject.id) }}</p>
        <ul v-if="group.templates.length" class="template-list">
          <li v-for="template in group.templates" :key="template.id">
            <div><h4 class="agreement-detail-heading">{{ localize(template.title) }}</h4><p class="metadata">{{ template.forms.length }} {{ locale === 'fr' ? 'formulaire(s) dans l’ordre présenté' : 'form(s) in the order shown' }}</p></div>
            <gcds-button v-if="portal.can({ subjectId: group.subject.id, context: { kind: 'agreement', agreementId: agreement.id } }, 'create')" button-role="secondary" :lang="locale" @gcdsClick="start(template.id)">{{ locale === 'fr' ? 'Créer un brouillon' : 'Create a draft' }}</gcds-button>
            <p v-else class="metadata">{{ locale === 'fr' ? 'Accès en lecture seule' : 'Read-only access' }}</p>
          </li>
        </ul>
        <p v-else class="empty-state">{{ locale === 'fr' ? 'Aucun formulaire disponible pour ce sujet.' : 'No forms available for this subject.' }}</p>
        <h4 class="agreement-detail-heading">{{ locale === 'fr' ? 'Historique des soumissions' : 'Submission history' }}</h4>
        <DiscoveryBundleList v-if="group.bundles.length" :bundles="group.bundles" heading-tag="h5" />
        <p v-else class="empty-state">{{ locale === 'fr' ? 'Aucune soumission pour ce sujet.' : 'No submissions for this subject.' }}</p>
      </section>
    </template>
    <div v-else class="empty-state">
      <h1>{{ locale === 'fr' ? 'Entente non accessible' : 'Agreement unavailable' }}</h1>
      <p>{{ locale === 'fr' ? 'Vérifiez l’organisation active et vos autorisations, ou choisissez une autre entente.' : 'Check your active organization and permissions, or choose another agreement.' }}</p>
    </div>
  </div>
</template>

<style scoped>
.agreement-section-heading { font: var(--gcds-heading-h3-desktop); }
.agreement-subject-heading { font: var(--gcds-heading-h5-desktop); }
.agreement-detail-heading { font: var(--gcds-heading-h6-desktop); }
.agreement-prose { max-inline-size: var(--gcds-text-character-limit); }
.agreement-section-link { margin-block: 0 var(--gcds-spacing-300); }
.agreement-section-link a { display: inline-flex; align-items: center; min-block-size: 2.75rem; padding-block: var(--gcds-spacing-100); }
.record-reference { margin-top: 2rem; }
.financial-summary { margin-block: 2rem 3rem; }
.detail-list { display: flex; flex-wrap: wrap; gap: 2rem 4rem; }
dt { color: #52575b; } dd { margin: .5rem 0 0; font-size: 1.4rem; font-weight: 600; }
.subject-section { padding-block: 1.5rem 2.5rem; border-top: 1px solid #d6d9dc; }
.template-list { list-style: none; padding: 0; }
.template-list li { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 1rem 0; }
h4 { margin-bottom: .35rem; }
@media (max-width: 40rem) { .template-list li { align-items: flex-start; flex-direction: column; } }
@media (width < 48em) {
  .agreement-section-heading { font: var(--gcds-heading-h3-mobile); }
  .agreement-subject-heading { font: var(--gcds-heading-h5-mobile); }
  .agreement-detail-heading { font: var(--gcds-heading-h6-mobile); }
}
</style>

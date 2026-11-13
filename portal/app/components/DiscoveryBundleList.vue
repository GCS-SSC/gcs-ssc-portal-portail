<script setup lang="ts">
import type { Bundle, Status } from '../domain/models'
const props = withDefaults(defineProps<{
  bundles: readonly Pick<Bundle, 'id' | 'title' | 'status' | 'outcome' | 'updatedAt' | 'subjectId' | 'context' | 'requests'>[]
  headingTag?: 'h3' | 'h5'
}>(), { headingTag: 'h3' })
const { locale, localize, localePath } = useLocale()
const portal = usePortal()
const statuses: Record<Status, { en: string; fr: string }> = {
  draft: { en: 'Draft', fr: 'Brouillon' }, submitted: { en: 'Submitted', fr: 'Soumis' },
  'under-review': { en: 'Under review', fr: 'En cours d’examen' },
  'information-requested': { en: 'Information requested', fr: 'Renseignements demandés' },
  completed: { en: 'Completed', fr: 'Terminé' }, withdrawn: { en: 'Withdrawn', fr: 'Retiré' },
}
function parentTitle(bundle: (typeof props.bundles)[number]) {
  const context = bundle.context
  const parent = context.kind === 'agreement' ? portal.state.value.agreements.find(item => item.id === context.agreementId) : portal.state.value.opportunities.find(item => item.id === context.opportunityId)
  return parent ? localize(parent.title) : ''
}
function subjectTitle(id: string) {
  const subject = portal.state.value.subjects.find(item => item.id === id)
  return subject ? localize(subject.label) : ''
}
function recordTitle(bundle: (typeof props.bundles)[number]) {
  return bundle.context.kind === 'application' ? parentTitle(bundle) || localize(bundle.title) : localize(bundle.title)
}
function recordPath(id: string) {
  return localePath(`/submissions/${id}?organization=${portal.organization.value?.id ?? ''}`)
}
function date(value: string) {
  return new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
}
</script>

<template>
  <ul class="record-list submission-list">
    <li v-for="bundle in props.bundles" :key="bundle.id" class="record-row">
      <div>
        <component :is="props.headingTag" class="record-title"><NuxtLink :to="recordPath(bundle.id)" :aria-label="`${recordTitle(bundle)} · ${bundle.context.kind === 'agreement' ? parentTitle(bundle) : localize(bundle.title)} · ${bundle.id}`">{{ recordTitle(bundle) }}</NuxtLink></component>
        <p class="metadata">{{ bundle.context.kind === 'application' ? localize(bundle.title) : parentTitle(bundle) }} · {{ subjectTitle(bundle.subjectId) }}</p>
        <p v-if="bundle.status === 'information-requested' && bundle.requests.at(-1)" class="request-message">{{ localize(bundle.requests[bundle.requests.length - 1]?.message ?? { en: '', fr: '' }) }}</p>
        <p class="metadata">{{ locale === 'fr' ? 'Mis à jour le' : 'Updated' }} {{ date(bundle.updatedAt) }} · <span class="record-id">{{ locale === 'fr' ? 'Identifiant du dossier' : 'Record ID' }}: {{ bundle.id }}</span></p>
        <NuxtLink v-if="bundle.status === 'information-requested'" :to="`${recordPath(bundle.id)}#requests-heading`" class="request-action">{{ locale === 'fr' ? 'Répondre à la demande' : 'Respond to request' }}</NuxtLink>
        <p v-if="bundle.outcome" class="outcome">{{ locale === 'fr' ? 'Résultat' : 'Outcome' }}: {{ localize(bundle.outcome.label) }}</p>
      </div>
      <span class="status" :class="`status-${bundle.status}`">{{ localize(statuses[bundle.status]) }}</span>
    </li>
  </ul>
</template>

<style scoped>
.submission-list { margin: 0; padding: 0; list-style: none; }
.record-row { display: flex; justify-content: space-between; gap: 1rem; padding: 1.25rem 0; border-bottom: 1px solid #d6d9dc; }
.record-title { font: var(--gcds-heading-h3-desktop); font-size: 1.12rem; margin: 0 0 .35rem; }
p { margin: .3rem 0 0; }
.record-id { overflow-wrap: anywhere; }
.request-action { display: inline-flex; align-items: center; min-block-size: 2.75rem; margin-top: .65rem; font-weight: 600; }
.status { flex-shrink: 0; align-self: flex-start; }
@media (max-width: 40rem) { .record-row { flex-direction: column; gap: .65rem; } }
@media (width < 48em) { .record-title { font: var(--gcds-heading-h3-mobile); font-size: 1.12rem; } }
</style>

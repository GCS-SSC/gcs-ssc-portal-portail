<script setup lang="ts">
import { readRouteId, displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteUpdate } from 'vue-router'
import { agencyAccessCopy } from '../../locales/common'
import { formsCopy, formScopeCopy } from '../../locales/forms'
import type { FormAssociation } from '../../domain/forms'
import { maximumForms } from '../../domain/forms'
const { locale, localePath } = useLocale()
const store = useForms()
const route = useRoute()
const { activeAgency, actorId } = useAdminTenancy()
const access = computed(() => agencyAccessCopy[locale.value])
const copy = computed(() => formsCopy[locale.value])
const scope = computed(() => formScopeCopy[locale.value])
const demo = useAdminDemo()
const hasOpportunityQuery = computed(() => readRouteId('opportunity', route.query.opportunity) !== undefined)
const hasStreamQuery = computed(() => readRouteId('stream', route.query.stream) !== undefined)
const opportunity = computed(() => hasStreamQuery.value ? undefined
  : store.opportunities.value.find(item => item.id === readRouteId('opportunity', route.query.opportunity)))
const stream = computed(() => hasOpportunityQuery.value ? undefined
  : store.streams.value.find(item => item.id === readRouteId('stream', route.query.stream)))
const invalidFilter = computed(() => (hasOpportunityQuery.value || hasStreamQuery.value) && !opportunity.value && !stream.value)
const search = ref('')
const names = ref({ en: '', fr: '' })
const sectionAttempted = ref(false)
const sectionError = ref(false)
const sectionDirty = computed(() => Boolean(names.value.en || names.value.fr))
const recoveryDialog = ref<HTMLDialogElement | null>(null)
const recoveryCancel = ref<HTMLElement | null>(null)
const recovered = ref(false)
let recoveryOpener: HTMLElement | null = null
const visibleForms = computed(() => {
  const term = search.value.trim().toLocaleLowerCase()
  return store.forms.value.filter(record => !term || `${record.id} ${record.draft.definition.title.en} ${record.draft.definition.title.fr}`.toLocaleLowerCase().includes(term))
})
const streamPath = (id: string) => localePath(`/forms?stream=${encodeURIComponent(id)}`)
const findStream = (id: string) => store.streams.value.find(item => item.id === id)
const visibleSections = computed(() => store.sections.value.filter(section => !stream.value || section.streamId === stream.value.id))
const opportunityForms = computed(() => visibleForms.value.filter(record => record.opportunityId
  && (!opportunity.value || record.opportunityId === opportunity.value.id)))
const opportunityTitle = (id?: string) => store.opportunities.value.find(item => item.id === id)?.title[locale.value]
const atLimit = computed(() => store.forms.value.length >= maximumForms)

function value(event: Event) {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
function clearSection() {
  names.value = { en: '', fr: '' }
  sectionAttempted.value = false
  sectionError.value = false
}
watch(sectionDirty, demo.setDirty)
watch([actorId, demo.resetGeneration], () => {
  recoveryDialog.value?.close()
  recoveryOpener = null
  recovered.value = false
  search.value = ''
  clearSection()
})
onBeforeRouteUpdate((to, from) => {
  if (to.query.stream === from.query.stream && to.query.opportunity === from.query.opportunity) return true
  return demo.requestDiscard()
})
watch([stream, opportunity], ([nextStream, nextOpportunity], [previousStream, previousOpportunity]) => {
  if (nextStream?.id !== previousStream?.id || nextOpportunity?.id !== previousOpportunity?.id) clearSection()
})
onBeforeUnmount(() => demo.setDirty(false))

async function focusSelectedSection() {
  const id = readRouteId('section', route.query.section)
  if (!stream.value || !visibleSections.value.some(section => section.id === id)) return
  await nextTick()
  if (typeof id === 'string') document.getElementById(id)?.focus()
}
onMounted(focusSelectedSection)
watch(() => route.query.section, focusSelectedSection)

async function create(association: FormAssociation) {
  const record = store.create(association)
  if (record) await navigateTo(localePath(`/forms/${record.id}`))
}
async function createSection() {
  const current = stream.value
  if (!current) return
  sectionAttempted.value = true
  if (!names.value.en.trim() || !names.value.fr.trim()) {
    await nextTick()
    document.getElementById(names.value.en.trim() ? 'section-name-fr' : 'section-name-en')?.focus()
    return
  }
  const section = store.createSection(current.id, names.value)
  if (!section) {
    sectionError.value = true
    return
  }
  clearSection()
  await nextTick()
  document.getElementById(section.id)?.focus()
}
async function openRecovery(event: Event) {
  recoveryOpener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  recoveryDialog.value?.showModal()
  await customElements.whenDefined('gcds-button')
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (recoveryDialog.value?.open) recoveryCancel.value?.focus()
}
async function closeRecovery() {
  recoveryDialog.value?.close()
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (recoveryOpener?.isConnected) recoveryOpener.focus()
}
async function recover() {
  const actor = actorId.value
  store.recover()
  await closeRecovery()
  if (actor !== actorId.value) return
  recovered.value = true
  await nextTick()
  document.getElementById('forms-recovered')?.focus()
}
</script>

<template>
  <article class="forms-library">
    <template v-if="!store.agencyId.value">
      <DemoPageHeading :title="access.heading" />
      <p>{{ access.guidance }}</p>
      <NuxtLink :to="localePath('/workspace')">{{ access.workspace }}</NuxtLink>
    </template>
    <template v-else>
      <DemoPageHeading :title="copy.title" />
      <p>{{ activeAgency?.name }}</p>
      <p v-if="opportunity">{{ scope.opportunity }} · <strong>{{ opportunity.title[locale] }}</strong></p>
      <p v-else-if="stream">{{ scope.stream }} · <strong>{{ stream.title[locale] }}</strong></p>
      <NuxtLink v-if="hasOpportunityQuery || hasStreamQuery" :to="localePath('/forms')">{{ copy.allForms }}</NuxtLink>
      <p v-else>{{ copy.intro }}</p>
      <gcds-notice v-if="invalidFilter" notice-role="warning" :notice-title="hasOpportunityQuery ? scope.unavailableTitle : scope.streamUnavailableTitle" notice-title-tag="h2" :lang="locale">
        <p>{{ hasOpportunityQuery ? scope.unavailable : scope.streamUnavailable }}</p>
      </gcds-notice>

      <gcds-notice v-if="store.storageStatus.value === 'temporary'" notice-role="warning" :notice-title="copy.temporaryTitle" notice-title-tag="h2" :lang="locale" role="status"><p>{{ copy.temporaryBody }}</p></gcds-notice>
      <gcds-notice v-if="store.storageStatus.value === 'recovery'" notice-role="warning" :notice-title="copy.recoveryTitle" notice-title-tag="h2" :lang="locale" role="status">
        <p>{{ copy.recoveryBody }}</p><gcds-button type="button" button-role="secondary" @click="openRecovery">{{ copy.recover }}</gcds-button>
      </gcds-notice>
      <p v-if="recovered" id="forms-recovered" tabindex="-1" role="status">{{ store.storageStatus.value === 'ready' ? copy.recovered : copy.recoveredTemporary }}</p>

      <template v-if="!invalidFilter">
        <p v-if="atLimit">{{ copy.limit }}</p>
        <form novalidate role="search" @submit.prevent>
          <gcds-input input-id="forms-search" name="forms-search" type="search" validate-on="other" :lang="locale" :label="copy.search" :value="search" @gcdsInput="search = value($event)" />
        </form>

        <section v-if="opportunity || !stream && opportunityForms.length">
          <h2>{{ scope.opportunityForms }}</h2>
          <gcds-button v-if="opportunity" type="button" :disabled="atLimit" @click="create({ opportunityId: opportunity.id })">{{ scope.createOpportunity }}</gcds-button>
          <p v-if="!opportunityForms.length" role="status">{{ scope.noOpportunityForms }}</p>
          <article v-for="record in opportunityForms" :key="record.id" class="form-row">
            <h3>{{ record.draft.definition.title[locale] }}</h3>
            <p v-if="!opportunity">{{ opportunityTitle(record.opportunityId) ?? scope.unavailableTitle }}</p>
            <p class="metadata">{{ displayRecordId('form', record.id) }} · {{ copy.draftSave }} {{ record.draft.sequence }}</p>
            <p>{{ copy.fields }}: {{ record.draft.definition.questions.length }} · {{ copy.versions }}: {{ record.published.length }}</p>
            <NuxtLink :to="localePath(`/forms/${record.id}`)" :aria-label="`${copy.open}: ${record.draft.definition.title[locale]} · ${displayRecordId('form', record.id)}`">{{ copy.open }}</NuxtLink>
          </article>
        </section>

        <template v-if="!opportunity">
          <section v-if="stream" aria-labelledby="new-section-heading">
            <h2 id="new-section-heading">{{ scope.createSection }}</h2>
            <form novalidate @submit.prevent.stop="createSection">
              <gcds-input id="section-name-en" input-id="form-section-en" name="form-section-en" :label="scope.sectionEnglish" required :lang="locale" validate-on="other" :maxlength="100" :value="names.en" :error-message="sectionAttempted && !names.en.trim() ? scope.sectionRequired : ''" @gcdsInput="names.en = value($event)" />
              <gcds-input id="section-name-fr" input-id="form-section-fr" name="form-section-fr" :label="scope.sectionFrench" required :lang="locale" validate-on="other" :maxlength="100" :value="names.fr" :error-message="sectionAttempted && !names.fr.trim() ? scope.sectionRequired : ''" @gcdsInput="names.fr = value($event)" />
              <p v-if="sectionError" role="alert">{{ scope.sectionError }}</p>
              <gcds-button type="submit">{{ scope.createSection }}</gcds-button>
            </form>
          </section>
          <p v-else-if="!visibleSections.length">{{ scope.chooseStream }} <NuxtLink :to="localePath('/funding')">{{ scope.funding }}</NuxtLink></p>
          <p v-if="stream && !visibleSections.length">{{ scope.noSections }}</p>
          <section v-for="section in visibleSections" :key="section.id">
            <h2 :id="section.id" tabindex="-1">{{ section.name[locale] }}</h2>
            <template v-if="!stream">
              <p v-if="findStream(section.streamId)">{{ scope.stream }} · <NuxtLink :to="streamPath(section.streamId)">{{ findStream(section.streamId)?.title[locale] }}</NuxtLink></p>
              <p v-else>{{ scope.streamUnavailableTitle }}</p>
            </template>
            <gcds-button v-if="findStream(section.streamId)" type="button" :disabled="atLimit" @click="create({ sectionId: section.id })">{{ scope.createSectionForm }}</gcds-button>
            <p v-if="!visibleForms.some(record => record.sectionId === section.id)" role="status">{{ scope.noSectionForms }}</p>
            <article v-for="record in visibleForms.filter(item => item.sectionId === section.id)" :key="record.id" class="form-row">
              <h3>{{ record.draft.definition.title[locale] }}</h3>
              <p class="metadata">{{ displayRecordId('form', record.id) }} · {{ copy.draftSave }} {{ record.draft.sequence }}</p>
            <p>{{ copy.fields }}: {{ record.draft.definition.questions.length }} · {{ copy.versions }}: {{ record.published.length }}</p>
              <NuxtLink :to="localePath(`/forms/${record.id}`)" :aria-label="`${copy.open}: ${record.draft.definition.title[locale]} · ${displayRecordId('form', record.id)}`">{{ copy.open }}</NuxtLink>
            </article>
          </section>
        </template>
      </template>
    <dialog ref="recoveryDialog" aria-labelledby="forms-recovery-title" aria-describedby="forms-recovery-description" @cancel.prevent="closeRecovery">
      <h2 id="forms-recovery-title">{{ copy.recover }}?</h2><p id="forms-recovery-description">{{ copy.recoveryConfirm }}</p>
      <div class="actions"><gcds-button ref="recoveryCancel" type="button" button-role="secondary" autofocus @click="closeRecovery">{{ copy.cancel }}</gcds-button><gcds-button type="button" button-role="danger" @click="recover">{{ copy.recover }}</gcds-button></div>
    </dialog>
    </template>
  </article>
</template>

<style scoped>
h2, h3 { overflow-wrap: anywhere; }
section { margin-block: 1.5rem; }
p { max-inline-size: var(--gcds-text-character-limit, 65ch); }
.actions { display: flex; flex-wrap: wrap; gap: 1rem; margin-block: 1.5rem; }
form { max-width: 40rem; margin-block: 1.5rem; }
.form-row { border-top: 1px solid #b8bfc5; padding-block: 1.5rem; }
.form-row h3 { font: var(--gcds-heading-h3-desktop); margin-block: 0 .5rem; }
.form-row p { margin-block: .5rem; }
.metadata { color: #555; overflow-wrap: anywhere; }
a { display: inline-flex; align-items: center; min-height: 44px; }
dialog { border: 0; max-width: min(42rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); overflow: auto; padding: 2rem; color: #333; }
dialog::backdrop { background: rgb(0 0 0 / .45); }
@media (width < 44em) { .form-row h3 { font: var(--gcds-heading-h3-mobile); } dialog { padding: 1.25rem; } }
</style>

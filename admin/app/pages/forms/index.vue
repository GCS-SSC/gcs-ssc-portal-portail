<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { formsCopy } from '../../locales/forms'
import { maximumForms } from '../../domain/forms'
const { locale, localePath } = useLocale()
const store = useForms()
const copy = computed(() => formsCopy[locale.value])
const search = ref('')
const recoveryDialog = ref<HTMLDialogElement | null>(null)
const recoveryCancel = ref<HTMLElement | null>(null)
const recovered = ref(false)
let recoveryOpener: HTMLElement | null = null
const visibleForms = computed(() => {
  const term = search.value.trim().toLocaleLowerCase()
  return store.forms.value.filter(record => !term || `${record.id} ${record.draft.definition.title.en} ${record.draft.definition.title.fr}`.toLocaleLowerCase().includes(term))
})
function value(event: Event) {
  const target = event.target
  return target && 'value' in target && typeof target.value === 'string' ? target.value : ''
}
async function create() {
  const record = store.create()
  if (record) await navigateTo(localePath(`/forms/${record.id}`))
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
  store.recover()
  await closeRecovery()
  recovered.value = true
  await nextTick()
  document.getElementById('forms-recovered')?.focus()
}
</script>

<template>
  <article class="forms-library">
    <h1>{{ copy.title }}</h1>
    <p>{{ copy.intro }}</p>
    <gcds-notice v-if="store.storageStatus.value === 'temporary'" notice-role="warning" :notice-title="copy.temporaryTitle" notice-title-tag="h2" :lang="locale" role="status"><p>{{ copy.temporaryBody }}</p></gcds-notice>
    <gcds-notice v-if="store.storageStatus.value === 'recovery'" notice-role="warning" :notice-title="copy.recoveryTitle" notice-title-tag="h2" :lang="locale" role="status">
      <p>{{ copy.recoveryBody }}</p><gcds-button type="button" button-role="secondary" @click="openRecovery">{{ copy.recover }}</gcds-button>
    </gcds-notice>
    <p v-if="recovered" id="forms-recovered" tabindex="-1" role="status">{{ store.storageStatus.value === 'ready' ? copy.recovered : copy.recoveredTemporary }}</p>
    <div class="actions"><gcds-button type="button" :disabled="store.forms.value.length >= maximumForms" @click="create">{{ copy.create }}</gcds-button></div>
    <p v-if="store.forms.value.length >= maximumForms">{{ copy.limit }}</p>
    <form novalidate role="search" @submit.prevent>
      <gcds-input input-id="forms-search" name="forms-search" type="search" validate-on="other" :lang="locale" :label="copy.search" :value="search" @gcdsInput="search = value($event)" />
    </form>
    <p v-if="!visibleForms.length" role="status">{{ copy.noResults }}</p>
    <article v-for="record in visibleForms" :key="record.id" class="form-row">
      <h2>{{ record.draft.definition.title[locale] }}</h2>
      <p class="metadata">{{ record.id }} · {{ copy.draftSave }} {{ record.draft.sequence }}</p>
      <p>{{ copy.fields }}: {{ record.draft.definition.questions.length }} · {{ copy.versions }}: {{ record.published.length }}</p>
      <NuxtLink :to="localePath(`/forms/${record.id}`)" :aria-label="`${copy.open}: ${record.draft.definition.title[locale]} · ${record.id}`">{{ copy.open }}</NuxtLink>
    </article>
    <dialog ref="recoveryDialog" aria-labelledby="forms-recovery-title" aria-describedby="forms-recovery-description" @cancel.prevent="closeRecovery">
      <h2 id="forms-recovery-title">{{ copy.recover }}?</h2><p id="forms-recovery-description">{{ copy.recoveryConfirm }}</p>
      <div class="actions"><gcds-button ref="recoveryCancel" type="button" button-role="secondary" autofocus @click="closeRecovery">{{ copy.cancel }}</gcds-button><gcds-button type="button" button-role="danger" @click="recover">{{ copy.recover }}</gcds-button></div>
    </dialog>
  </article>
</template>

<style scoped>
p { max-inline-size: var(--gcds-text-character-limit, 65ch); }
.actions { display: flex; flex-wrap: wrap; gap: 1rem; margin-block: 1.5rem; }
form { max-width: 40rem; margin-block: 1.5rem; }
.form-row { border-top: 1px solid #b8bfc5; padding-block: 1.5rem; }
.form-row h2 { font: var(--gcds-heading-h3-desktop); margin-block: 0 .5rem; }
.form-row p { margin-block: .5rem; }
.metadata { color: #555; overflow-wrap: anywhere; }
a { display: inline-flex; align-items: center; min-height: 44px; }
dialog { border: 0; max-width: min(42rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); overflow: auto; padding: 2rem; color: #333; }
dialog::backdrop { background: rgb(0 0 0 / .45); }
@media (width < 44em) { .form-row h2 { font: var(--gcds-heading-h3-mobile); } dialog { padding: 1.25rem; } }
</style>

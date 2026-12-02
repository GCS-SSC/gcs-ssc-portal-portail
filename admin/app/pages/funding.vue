<script setup lang="ts">
import FundingCatalogue from '~/components/funding/FundingCatalogue.vue'
import { onBeforeRouteUpdate } from 'vue-router'
import { catalogueKinds, childKinds, parseFundingAmount } from '~/domain/agencyFunding'
import type { FundingKind, FundingRecord } from '~/domain/agencyFunding'
import { fundingCopy } from '~/locales/funding'

const route = useRoute()
const { locale, localePath } = useLocale()
const demo = useAdminDemo()
const { actorId } = useAdminTenancy()
const { activeAgency, records, storageStatus, editable, save } = useAgencyFunding()
const copy = computed(() => fundingCopy[locale.value])
const source = computed(() => activeAgency.value?.source === 'extension' ? copy.value.extension : copy.value.manual)
const recordId = computed(() => route.query.record)
const byId = computed(() => new Map(records.value.map(item => [item.id, item])))
const record = computed(() => typeof recordId.value === 'string' ? byId.value.get(recordId.value) : undefined)
const parent = computed(() => record.value?.parentId ? byId.value.get(record.value.parentId) : undefined)
const outcomes = computed(() => records.value.filter(item => item.kind === 'outcome'
  && item.parentId === (record.value?.kind === 'agreement' ? record.value.parentId : parent.value?.kind === 'agreement' ? parent.value.parentId : undefined)))
const sections = computed(() => {
  const kinds = record.value ? childKinds[record.value.kind] : ['program'] as const
  return kinds.map(kind => ({
    kind,
    title: isCatalogueKind(kind) ? copy.value.sections[kind] : copy.value.kinds[kind],
    entries: records.value.filter(item => item.kind === kind && item.parentId === (record.value?.id ?? null)),
  }))
})
const money = computed(() => new Intl.NumberFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', {
  style: 'currency', currency: 'CAD',
}))

function isCatalogueKind(kind: FundingKind): kind is typeof catalogueKinds[number] {
  return catalogueKinds.some(item => item === kind)
}
function recordPath(id: string) {
  return localePath(`/funding?record=${encodeURIComponent(id)}`)
}

type Draft = {
  agencyId: string
  kind: FundingKind
  id: string | null
  parentId: string | null
  title: { en: string, fr: string }
  description: { en: string; fr: string }
  outcomeId: string
  amount: string
}
const draft = ref<Draft | null>(null)
const checked = ref(false)
const failed = ref(false)
const saved = ref(false)
const editor = useTemplateRef<HTMLDialogElement>('editor')
const titleControl = useTemplateRef<HTMLElement>('titleControl')
const recordHeading = useTemplateRef<HTMLElement>('recordHeading')
let opener: HTMLElement | null = null
const invalidTitle = (language: 'en' | 'fr') => {
  const title = draft.value?.title[language].trim() ?? ''
  return checked.value && (title.length === 0 || title.length > 120)
}
const invalidAmount = computed(() =>
  checked.value && draft.value?.kind === 'lineItem' && parseFundingAmount(draft.value.amount) === null
)

async function openEditor(event: Event, kind: FundingKind, item?: Readonly<FundingRecord>) {
  const agency = activeAgency.value
  if (!agency || !editable.value) return
  opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  checked.value = false
  failed.value = false
  saved.value = false
  draft.value = {
    agencyId: agency.id,
    kind,
    id: item?.id ?? null,
    parentId: item ? item.parentId : record.value?.id ?? null,
    title: item ? { ...item.title } : { en: '', fr: '' },
    description: { en: item?.description?.en ?? '', fr: item?.description?.fr ?? '' },
    outcomeId: item?.outcomeId ?? '',
    amount: item?.amountCents == null ? '' : (item.amountCents / 100).toFixed(2),
  }
  await nextTick()
  editor.value?.showModal()
  titleControl.value?.focus()
}

function closeEditor(restoreFocus = true) {
  editor.value?.close()
  draft.value = null
  demo.setDirty(false)
  if (restoreFocus && opener?.isConnected) opener.focus()
  opener = null
}

function update(event: Event, key: 'en' | 'fr' | 'amount', field: 'title' | 'description' = 'title') {
  const target = event.target
  if (!draft.value || !target || !('value' in target) || typeof target.value !== 'string') return
  if (key === 'amount') draft.value.amount = target.value
  else draft.value[field][key] = target.value
  demo.setDirty(true)
}

async function submit() {
  if (!draft.value) return
  checked.value = true
  const missingDescription = draft.value.kind === 'program'
    ? (['en', 'fr'] as const).find(lang => !draft.value?.description[lang].trim())
    : undefined
  const firstInvalid = invalidTitle('en') ? 'funding-title-en'
    : invalidTitle('fr') ? 'funding-title-fr'
    : missingDescription ? 'funding-description-' + missingDescription
    : draft.value.kind === 'activity' && !draft.value.outcomeId ? 'funding-outcome'
    : invalidAmount.value ? 'funding-amount' : null
  if (firstInvalid) {
    await nextTick()
    document.getElementById(firstInvalid)?.focus()
    return
  }
  const { agencyId, kind, id, parentId, title, amount, description, outcomeId } = draft.value
  const savedId = save({
    agencyId, kind, id, parentId,
    fields: { title, description: kind === 'program' ? description : undefined, outcomeId: kind === 'activity' ? outcomeId : undefined, amountCents: kind === 'lineItem' ? parseFundingAmount(amount) : null },
  })
  if (!savedId) {
    failed.value = true
    return
  }
  closeEditor()
  saved.value = true
}

onBeforeRouteUpdate(async (to, from) => {
  if (to.query.record === from.query.record || !draft.value) return true
  if (!await demo.requestDiscard()) return false
  closeEditor(false)
  return true
})
watch([actorId, demo.resetGeneration], () => {
  if (draft.value) closeEditor(false)
  saved.value = false
})
watch(recordId, async () => {
  saved.value = false
  await nextTick()
  recordHeading.value?.focus()
})
</script>

<template>
  <article class="funding">
    <div ref="recordHeading" tabindex="-1"><DemoPageHeading :title="copy.funding" /></div>
    <p v-if="!activeAgency">{{ copy.root }}</p>
    <template v-else>
      <p class="agency"><strong>{{ activeAgency.name }}</strong><br>{{ source }}</p>
      <p v-if="activeAgency.source === 'manual' && storageStatus !== 'ready'" role="status">
        {{ storageStatus === 'recovery' ? copy.recovery : copy.temporary }}
      </p>
      <p v-if="saved" role="status">{{ storageStatus === 'ready' ? copy.saved : copy.savedTemporary }}</p>

      <Teleport v-if="recordId !== undefined" to="#admin-record-breadcrumbs" defer>
        <DemoBreadcrumbs :lang="locale"
          :items="[{ label: copy.catalogue, to: localePath('/funding') }, ...(parent ? [{ label: parent.title[locale], to: recordPath(parent.id) }] : [])]" />
      </Teleport>
      <p v-if="recordId !== undefined && !record" role="status">{{ copy.missing }}</p>
      <template v-else>
        <section v-if="record" aria-labelledby="funding-record-title">

          <h2 id="funding-record-title">{{ record.title[locale] }}</h2>
          <p v-if="record.description">{{ record.description[locale] }}</p>
          <p class="record-kind">{{ copy.kinds[record.kind] }}</p>
          <dl>
            <div><dt>{{ copy.source }}</dt><dd>{{ source }}</dd></div>
            <div><dt>{{ activeAgency.source === 'extension' ? copy.reference : copy.recordId }}</dt><dd>{{ record.id }}</dd></div>
            <div v-if="record.outcomeId"><dt>{{ copy.outcome }}</dt><dd><NuxtLink :to="recordPath(record.outcomeId)">{{ byId.get(record.outcomeId)?.title[locale] }}</NuxtLink></dd></div>
            <div v-if="record.amountCents !== null"><dt>{{ copy.amount }}</dt><dd>{{ money.format(record.amountCents / 100) }}</dd></div>
          </dl>
          <div class="actions">
            <gcds-button v-if="editable" type="button" size="small" button-role="secondary" :lang="locale" @gcdsClick="openEditor($event, record.kind, record)">
              {{ copy.edit }}
            </gcds-button>
            <NuxtLink v-if="record.kind === 'opportunity'" class="context-link" :to="localePath(`/forms?opportunity=${encodeURIComponent(record.id)}`)">
              {{ copy.design }}
            </NuxtLink>
            <NuxtLink v-if="record.kind === 'stream' || (record.kind === 'agreement' && parent)" class="context-link" :to="localePath(`/forms?stream=${encodeURIComponent(record.kind === 'stream' ? record.id : parent?.id ?? '')}`)">
              {{ copy.designStream }}
            </NuxtLink>
          </div>
        </section>

        <section v-for="section in sections" :key="section.kind" class="catalogue-section" :aria-labelledby="`funding-${section.kind}`">
          <div class="section-heading">
            <component :is="record ? 'h3' : 'h2'" :id="`funding-${section.kind}`">{{ section.title }}</component>
            <gcds-button v-if="editable && (section.kind !== 'activity' || outcomes.length) && (record || section.kind === 'program')" type="button" size="small" button-role="secondary" :lang="locale" @gcdsClick="openEditor($event, section.kind)">
              {{ copy.add }} · {{ copy.kinds[section.kind] }}
            </gcds-button>
          </div>
          <p v-if="section.kind === 'activity' && !outcomes.length">{{ copy.noOutcomes }}</p>
          <FundingCatalogue v-if="!record" :records="records" :locale="locale" />
          <p v-else-if="!section.entries.length">{{ copy.empty }}</p>
          <ul v-else class="record-list">
            <li v-for="item in section.entries" :key="item.id">
              <NuxtLink class="context-link" :to="recordPath(item.id)">{{ item.title[locale] }}</NuxtLink>
              <span v-if="item.amountCents !== null">{{ money.format(item.amountCents / 100) }}</span>
            </li>
          </ul>
        </section>
      </template>

      <dialog ref="editor" aria-labelledby="funding-editor-title" @cancel.prevent="closeEditor()">
        <form v-if="draft" novalidate @submit.prevent="submit">
          <h2 id="funding-editor-title">{{ draft.id ? copy.edit : copy.add }} · {{ copy.kinds[draft.kind] }}</h2>
          <p v-if="draft.parentId">{{ copy.parent }} · {{ byId.get(draft.parentId)?.title[locale] }}</p>
          <gcds-input ref="titleControl" id="funding-title-en" input-id="funding-title-en" name="funding-title-en" :label="copy.english" :value="draft.title.en" :lang="locale" :error-message="invalidTitle('en') ? copy.required : ''" maxlength="120" required validate-on="other" @gcdsInput="update($event, 'en')" />
          <gcds-input id="funding-title-fr" input-id="funding-title-fr" name="funding-title-fr" :label="copy.french" :value="draft.title.fr" :lang="locale" :error-message="invalidTitle('fr') ? copy.required : ''" maxlength="120" required validate-on="other" @gcdsInput="update($event, 'fr')" />
          <template v-if="draft.kind === 'program'">
            <gcds-textarea v-for="language in (['en', 'fr'] as const)" :key="language"
              :id="'funding-description-' + language" :textarea-id="'funding-description-' + language" :name="'funding-description-' + language"
              :label="copy.description[language]" :lang="locale" :value="draft.description[language]" required :maxlength="2000" validate-on="other"
              :error-message="checked && !draft.description[language].trim() ? copy.descriptionRequired : ''"
              @gcdsInput="update($event, language, 'description')" />
          </template>
          <gcds-select v-if="draft.kind === 'activity'" id="funding-outcome" select-id="funding-outcome" name="funding-outcome"
            :label="copy.outcome" :lang="locale" :value="draft.outcomeId" :default-value="copy.chooseOutcome" required validate-on="other"
            :error-message="checked && !draft.outcomeId ? copy.outcomeRequired : ''"
            @gcdsChange="draft.outcomeId = $event.detail; demo.setDirty(true)">
            <option v-for="outcome in outcomes" :key="outcome.id" :value="outcome.id">{{ outcome.title[locale] }}</option>
          </gcds-select>
          <gcds-input v-if="draft.kind === 'lineItem'" id="funding-amount" input-id="funding-amount" name="funding-amount" :label="copy.amount" :hint="copy.amountHint" :value="draft.amount" :lang="locale" :error-message="invalidAmount ? copy.invalidAmount : ''" required validate-on="other" @gcdsInput="update($event, 'amount')" />
          <p v-if="failed" role="alert">{{ copy.failed }}</p>
          <div class="dialog-actions">
            <gcds-button type="submit" :lang="locale">{{ copy.save }}</gcds-button>
            <gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="closeEditor()">{{ copy.cancel }}</gcds-button>
          </div>
        </form>
      </dialog>
    </template>
  </article>
</template>

<style scoped>
.funding { max-width: 55rem; overflow-wrap: anywhere; }
.agency, .parent, .record-kind { margin-block: 0 .75rem; }
.actions, .section-heading { display: flex; align-items: center; flex-wrap: wrap; gap: .75rem 1.25rem; }
.section-heading :is(h2, h3) { margin: 0; }
.catalogue-section { margin-top: 2rem; }
.record-list { padding: 0; margin-block: .5rem 0; list-style: none; }
.record-list li { border-top: 1px solid var(--gcds-border-default, #d6d9dc); padding-block: .25rem; }
.record-list span { display: block; font: var(--gcds-font-text-small); margin-bottom: .5rem; }
.context-link { display: inline-flex; align-items: center; min-height: 44px; }
dl { display: flex; flex-wrap: wrap; gap: .75rem 2rem; margin-block: 1rem; }
dt { font-weight: 700; }
dd { margin: 0; }
dialog gcds-input { display: block; margin-top: .75rem; }
</style>

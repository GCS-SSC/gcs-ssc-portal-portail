<script setup lang="ts">
import { canonicalPagePath } from '../../../../shared/page-locales'
import { agencyBusinessPath, sharedOpportunities, sharedOpportunity } from '~/domain/production'
import { blankText, dates, languages, listingCommand, listingDraft, listingErrors, mergeListing } from '~/domain/opportunityListing'
import type { ListingChoices, ListingDraft, ListingField, ListingOpportunity, ListingPart } from '~/domain/opportunityListing'
import { productionCopy } from '~/locales/production'
import { listingCopy } from '~/locales/opportunityListing'
import AdminOpportunityListingConflict from './AdminOpportunityListingConflict.vue'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; opportunity: ListingOpportunity; field: ListingField }>()
const emit = defineEmits<{ saved: [opportunity: ListingOpportunity]; cancel: []; refresh: [] }>()
const { locale } = useLocale()
const { profile } = useAdminProduction()
const agencies = computed(() => (profile.value?.agencies ?? []).toSorted((a, b) =>
  a.name[locale.value].localeCompare(b.name[locale.value], locale.value)))
const copy = computed(() => listingCopy[locale.value])
const base = shallowRef(props.opportunity)
const path = agencyBusinessPath(props.agencyId) + '/opportunities'
function editorDraft(values: ListingDraft) {
  return props.field === 'funder' && !agencies.value.some(agency => agency.id === values.funderId)
    ? { ...values, funderId: '' } : values
}
const draft = reactive(editorDraft(listingDraft(base.value, props.field, locale.value)))
type Recovery = { stage: 'reload' | 'review' } | {
  stage: 'choose'; previous: ListingDraft; choices: ListingChoices; part: ListingPart
}
const recovery = shallowRef<Recovery>()
const latestDraft = computed(() => listingDraft(base.value, props.field, locale.value))
const skipping = computed(() => Boolean(recovery.value && draft.supportSkipped))
const pending = computed(() => recovery.value?.stage === 'choose' ? recovery.value : undefined)
const original = ref(JSON.stringify(draft))
const dirty = computed(() => Boolean(pending.value) || original.value !== JSON.stringify(draft))
const { busy, failure, run } = useAdminAction()
const blocked = computed(() => busy.value || recovery.value?.stage === 'reload' || Boolean(pending.value))
const attempted = ref(false)
const errors = computed(() => attempted.value ? listingErrors(props.field, draft, base.value) : new Map<string, never>())
const summary = useTemplateRef('summary')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const repeat = ['regions', 'applicants', 'objectives'].includes(props.field)
const limit = ['regions', 'applicants'].includes(props.field) ? 120 : ['objectives', 'summary'].includes(props.field) ? 255 : 5000
let decide: ((answer: boolean) => void) | undefined
let active = true
async function guard() {
  if (busy.value || decide) return false
  const leave = !dirty.value || await new Promise<boolean>(resolve => {
    decide = resolve
    dialog.value?.showModal()
  })
  if (leave && recovery.value) emit('refresh')
  return leave
}
function resolveDiscard(answer: boolean) {
  dialog.value?.close()
  decide?.(answer)
  decide = undefined
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value || busy.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onBeforeRouteLeave((to, from) => canonicalPagePath(to.path) === canonicalPagePath(from.path)
  && JSON.stringify(to.query) === JSON.stringify(from.query) ? true : guard())
onBeforeRouteUpdate((to, from) => JSON.stringify(to.query) === JSON.stringify(from.query) ? true : guard())
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => {
  active = false
  window.removeEventListener('beforeunload', beforeUnload)
  decide?.(false)
})
function documentLabel(id: string) {
  if (id === 'opensAt' || id === 'closesAt') return copy.value[id]
  if (id === 'amount' || id === 'funder') return copy.value[props.field]
  const number = Number(id.match(/\d+/)?.[0]) + 1
  if (id.startsWith('url')) return copy.value.address + ' ' + number
  const link = id.startsWith('link')
  return (link ? copy.value.link : copy.value[props.field]) + (repeat || link ? ' ' + number : '')
    + ' — ' + (id.endsWith('en') ? copy.value.en : copy.value.fr)
}
function error(id: string) {
  const code = errors.value.get(id)
  return code ? copy.value[code] : ''
}
function focus(id: string) {
  const host = document.getElementById('listing-' + id)
  const input = host?.shadowRoot?.querySelector<HTMLElement>('input,textarea,select,button')
  if (input) input.focus()
  else host?.focus()
}
async function update(kind: 'link' | 'row', index?: number) {
  const items = kind === 'link' ? draft.links : draft.rows
  if (index !== undefined) items.splice(index, 1)
  else if (kind === 'link') draft.links.push({ label: blankText(), url: '' })
  else draft.rows.push(blankText())
  await nextTick()
  const position = Math.min(index ?? items.length - 1, items.length - 1)
  requestAnimationFrame(() => focus(position < 0 ? 'add-link' : kind + '-' + position + 'en'))
}
async function reconcile(previous: ListingDraft, choices: ListingChoices) {
  const latest = latestDraft.value
  const result = mergeListing({ key: props.field, original: previous, local: draft, latest, choices })
  const [part] = result.conflicts
  recovery.value = part ? { stage: 'choose', previous, choices, part } : { stage: 'review' }
  if (!part) {
    original.value = JSON.stringify(editorDraft(latest))
    Object.assign(draft, editorDraft(result.draft))
    if (props.field === 'funder' && result.draft.funderId && !draft.funderId) {
      emit('cancel')
      return
    }
  }
  await nextTick()
  if (active) focus(part ? 'choice' : 'first')
}
async function choose(choice: 'mine' | 'latest') {
  if (!pending.value) return
  const { previous, choices, part } = pending.value
  await reconcile(previous, { ...choices, [part]: choice })
}
async function reload() {
  const items = await run(() => adminRequest(path, sharedOpportunities))
  if (!active) return
  const latest = items?.find(item => item.id === base.value.id)
  if (!latest) {
    if (items) failure.value = 'conflict'
    await nextTick()
    summary.value?.focus()
    return
  }
  const previous = listingDraft(base.value, props.field, locale.value)
  base.value = latest
  attempted.value = false
  await reconcile(previous, {})
}
async function addSupport() {
  draft.supportSkipped = false
  await nextTick()
  focus('first')
}
async function save(skip = skipping.value) {
  if (blocked.value) return
  attempted.value = !skip
  if (!errors.value.size) {
    const result = await run(async () => adminRequest(path, sharedOpportunity, {
      method: 'PUT', body: await listingCommand({ opportunity: base.value, key: props.field, draft, skip }),
    }))
    if (!active) return
    if (result) {
      original.value = JSON.stringify(draft)
      recovery.value = undefined
      emit('saved', result)
      return
    }
    if (failure.value === 'conflict') {
      recovery.value = { stage: 'reload' }
      draft.supportSkipped = skip
    }
  }
  await nextTick()
  summary.value?.focus()
}
</script>

<template>
  <form class="listing-form" novalidate @submit.prevent.stop="save()">
    <div v-if="errors.size || failure" ref="summary" role="alert" tabindex="-1">
      <AdminRequestError :code="failure" />
      <gcds-button v-if="recovery?.stage === 'reload'" :lang="locale" type="button" button-role="secondary" :disabled="busy" @gcdsClick="reload">{{ copy.reload }}</gcds-button>
      <h3 v-if="errors.size">{{ copy.errors }}</h3>
      <ul v-if="errors.size">
        <li v-for="[id, code] in errors" :key="id">
          <a :href="'#listing-' + id" @click.prevent="focus(id)">{{ documentLabel(id) }} — {{ copy[code] }}</a>
        </li>
      </ul>
    </div>
    <AdminOpportunityListingConflict v-if="pending" :key="pending.part" :field="field" :part="pending.part"
      :mine="draft" :latest="latestDraft" :my-funder="agencies.find(agency => agency.id === draft.funderId)?.name[locale]"
      :saved-funder="base.context.information?.funder?.title[locale]" @choose="choose" />
    <div v-else id="listing-first" tabindex="-1">
      <p v-if="recovery?.stage === 'review'" role="status">{{ copy.merged }}</p>
      <gcds-select v-if="field === 'funder'" id="listing-funder" select-id="listing-funder" name="funderId"
        :key="locale" :lang="locale" :label="copy.funder" :value="draft.funderId" :error-message="error('funder')"
        required validate-on="other" :disabled="busy" @gcdsChange="draft.funderId = adminInput($event)">
        <option value="">{{ productionCopy[locale].selectFundingAgency }}</option>
        <option v-for="agency in agencies" :key="agency.id" :value="agency.id">{{ agency.name[locale] }}</option>
      </gcds-select>
      <template v-else-if="field === 'opensAt' || field === 'closesAt'">
        <p>{{ copy.window }}</p>
        <gcds-input v-for="date in dates" :id="'listing-' + date" :key="date" :input-id="'listing-' + date" :name="date"
          :label="copy[date] + ' (UTC)'" :lang="locale" :value="draft[date]" :error-message="error(date)" :disabled="busy"
          required validate-on="other" @gcdsInput="draft[date] = adminInput($event)" />
      </template>
      <gcds-input v-else-if="field.endsWith('Cents')" id="listing-amount" input-id="listing-amount" name="amount"
        :lang="locale" :label="copy[field]" :hint="copy.amount" :value="draft.amount" :error-message="error('amount')"
        required validate-on="other" :disabled="busy" @gcdsInput="draft.amount = adminInput($event)" />
      <template v-else-if="skipping">
        <p>{{ copy.skipped }}</p>
        <gcds-button type="button" :lang="locale" button-role="secondary" :disabled="blocked" @gcdsClick="addSupport">
          {{ copy.addSupport }}
        </gcds-button>
      </template>
      <template v-else>
        <div v-for="(row, index) in draft.rows" :key="index">
          <template v-for="lang in languages" :key="lang">
            <gcds-input v-if="limit === 120" :id="'listing-row-' + index + lang" :input-id="'listing-row-' + index + lang"
              :name="'row-' + index + lang" :lang="locale" :label="documentLabel('row-' + index + lang)" :maxlength="limit"
              :value="row[lang]" :disabled="busy" :error-message="error('row-' + index + lang)" required validate-on="other"
              @gcdsInput="row[lang] = adminInput($event)" />
            <gcds-textarea v-else :id="'listing-row-' + index + lang" :textarea-id="'listing-row-' + index + lang"
              :name="'row-' + index + lang" :lang="locale" :label="documentLabel('row-' + index + lang)" :maxlength="limit"
              :value="row[lang]" :disabled="busy" :error-message="error('row-' + index + lang)" required validate-on="other"
              @gcdsInput="row[lang] = adminInput($event)" />
          </template>
          <gcds-button v-if="repeat && draft.rows.length > 1" type="button" :lang="locale" :disabled="busy" button-role="secondary"
            @gcdsClick="update('row', index)">{{ copy.remove }} {{ copy[field] }} {{ index + 1 }}</gcds-button>
        </div>
        <gcds-button v-if="repeat && draft.rows.length < 50" :lang="locale" type="button" button-role="secondary" :disabled="busy"
          @gcdsClick="update('row')">{{ copy.add }} {{ copy[field] }}</gcds-button>
        <template v-if="field === 'instructions'">
          <div v-for="(link, index) in draft.links" :key="index">
            <gcds-input v-for="lang in languages" :id="'listing-link-' + index + lang" :key="lang" :input-id="'listing-link-' + index + lang"
              :name="'link-' + index + lang" :label="documentLabel('link-' + index + lang)" :lang="locale" :value="link.label[lang]"
              required validate-on="other" :disabled="busy" :error-message="error('link-' + index + lang)" :maxlength="255"
              @gcdsInput="link.label[lang] = adminInput($event)" />
            <gcds-input :id="'listing-url-' + index" :input-id="'listing-url-' + index" :name="'url-' + index" :lang="locale"
              :label="documentLabel('url-' + index)" required validate-on="other" :disabled="busy" :value="link.url"
              :error-message="error('url-' + index)" @gcdsInput="link.url = adminInput($event)" />
            <gcds-button type="button" :lang="locale" :disabled="busy" button-role="secondary"
              @gcdsClick="update('link', index)">{{ copy.removeLink }} {{ index + 1 }}</gcds-button>
          </div>
          <gcds-button v-if="draft.links.length < 50" id="listing-add-link" type="button" :lang="locale" :disabled="busy"
            button-role="secondary" @gcdsClick="update('link')">{{ copy.addLink }}</gcds-button>
        </template>
      </template>
    </div>
    <div class="production-actions">
      <gcds-button type="submit" :lang="locale" :disabled="blocked">{{ copy.save }}</gcds-button>
      <gcds-button v-if="field === 'support' && !skipping" type="button" :lang="locale" button-role="secondary" :disabled="blocked"
        @gcdsClick="save(true)">{{ copy.skip }}</gcds-button>
      <gcds-button type="button" :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="emit('cancel')">{{ copy.cancel }}</gcds-button>
    </div>
  </form>
  <dialog ref="dialog" aria-labelledby="listing-warning" @cancel.prevent="resolveDiscard(false)">
    <h2 id="listing-warning">{{ copy.warning }}</h2>
    <div class="dialog-actions">
      <gcds-button :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ copy.stay }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="resolveDiscard(true)">{{ copy.discard }}</gcds-button>
    </div>
  </dialog>
</template>

<style scoped>
.listing-form, .listing-form div:not(.production-actions) { display: grid; gap: 1rem; min-width: 0; }
.listing-form { max-width: 46rem; }
@media (max-width: 24rem) {
  #listing-funder {
    --gcds-select-font-mobile: var(--gcds-font-text-small-mobile);
    --gcds-select-padding: .5rem 2rem .5rem .5rem;
  }
}
</style>

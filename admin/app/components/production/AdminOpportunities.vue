<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { fundingCatalogue, fundingFields, opportunityOption, opportunityOptionKey, opportunityWindow, parseFundingAmount } from '~/domain/agencyFunding'
import type { FundingCatalogueSnapshot, FundingRecord } from '~/domain/agencyFunding'
import { agencyBusinessPath, sharedOpportunities, sharedOpportunity } from '~/domain/production'
import { fundingCopy } from '~/locales/funding'
import { opportunityMetadata, productionCopy } from '~/locales/production'
import AdminRequestError from './AdminRequestError.vue'

const props = defineProps<{ agencyId: string; writable: boolean }>()
const { locale, localePath, t } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const funding = computed(() => fundingCopy[locale.value])
const path = agencyBusinessPath(props.agencyId) + '/catalogue'
const catalogue = shallowRef<FundingCatalogueSnapshot>()
const opportunityPath = agencyBusinessPath(props.agencyId) + '/opportunities'
const items = shallowRef<z.infer<typeof sharedOpportunities>>([])
const read = useAdminAction()
const write = useAdminAction()
const list = useTemplateRef('list')
const saved = ref(false)
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const selected = shallowRef<z.infer<typeof sharedOpportunity>>()
const draft = reactive({ en: '', fr: '', streamIds: [] as string[], opensAt: '', closesAt: '' })
const metadata = computed(() => opportunityMetadata[locale.value])
const metadataGroups = ['applicants', 'regions', 'funder'] as const
type MetadataGroup = typeof metadataGroups[number]
type OptionTitle = FundingRecord['title']
const names = reactive<Record<MetadataGroup, OptionTitle[]>>({ applicants: [], regions: [], funder: [] })
const maximum = ref('')
const maximumCents = computed(() => maximum.value.trim() ? parseFundingAmount(maximum.value) : undefined)
const attempted = ref(false)
const streamSearch = ref('')
let allocatedId: string | undefined
const records = computed(() => catalogue.value?.records ?? [])
const byId = computed(() => new Map(records.value.map(item => [item.id, item])))
const streams = computed(() => records.value.filter(item => item.kind === 'stream'))
function streamLabel(id: string, language = locale.value) {
  const stream = byId.value.get(id)
  const program = byId.value.get(stream?.parentId ?? '')
  return [stream?.title[language], program?.title[language]].join(' · ')
}
const options = computed(() => streams.value.map(stream => ({
  id: 'stream-' + stream.id, value: stream.id, label: streamLabel(stream.id),
})).filter(option => option.label.toLowerCase().includes(streamSearch.value.trim().toLowerCase())))
const visibleIds = computed(() => new Set(options.value.map(option => option.value)))
const visibleSelections = computed(() => draft.streamIds.filter(id => visibleIds.value.has(id)))
function selectStreams(event: Event) {
  if (!(event instanceof CustomEvent)) return
  const checked = z.array(z.string()).safeParse(event.detail)
  if (!checked.success) return
  const hidden = draft.streamIds.filter(id => !visibleIds.value.has(id))
  draft.streamIds = [...hidden, ...checked.data]
}
const opportunitiesById = computed(() => new Map(items.value.map(item => [item.id, item])))
const opportunities = computed(() => items.value.map(({ id, context }) => ({
  id, agencyId: props.agencyId, reference: displayRecordId('opportunity', id),
  context: {
    ...context,
    streams: context.streams.map(stream => byId.value.has(stream.id)
      ? { id: stream.id, title: { en: streamLabel(stream.id, 'en'), fr: streamLabel(stream.id, 'fr') } }
      : stream),
  },
})))
function contextPath(section: 'forms' | 'organizations', id: string) {
  const query = new URLSearchParams({ agency: props.agencyId, context: id })
  if (section === 'forms') query.set('view', 'publish')
  return localePath('/' + section + '?' + query)
}
async function load() {
  const result = await read.run(() => Promise.all([
    adminRequest(path, fundingCatalogue),
    adminRequest(opportunityPath, sharedOpportunities),
  ]))
  if (result) {
    catalogue.value = result[0]
    items.value = result[1]
    write.failure.value = undefined
  }
}
onMounted(load)
const missingStreams = ref(false)
async function open(id?: string) {
  const item = id ? opportunitiesById.value.get(id) : undefined
  if (id && !item) return
  const assigned = item?.context.streams.map(stream => stream.id) ?? []
  const available = assigned.filter(stream => byId.value.get(stream)?.kind === 'stream')
  missingStreams.value = available.length !== assigned.length
  selected.value = item
  allocatedId = undefined
  saved.value = false
  attempted.value = false
  streamSearch.value = ''
  write.failure.value = undefined
  const info = item?.context.information
  names.applicants = info?.applicants?.map(option => ({ ...option.title })) ?? [{ en: '', fr: '' }]
  names.regions = info?.regions?.map(option => ({ ...option.title })) ?? [{ en: '', fr: '' }]
  names.funder = [info?.funder ? { ...info.funder.title } : { en: '', fr: '' }]
  maximum.value = info?.maximumCents === undefined ? '' : (info.maximumCents / 100).toFixed(2).replace('.', locale.value === 'fr' ? ',' : '.')
  Object.assign(draft, {
    en: item?.context.title.en ?? '', fr: item?.context.title.fr ?? '', streamIds: missingStreams.value ? [] : available,
    opensAt: item?.context.opensAt ?? '', closesAt: item?.context.closesAt ?? '',
  })
  await nextTick()
  dialog.value?.showModal()
  focusField('en')
}
function focusField(name: string) {
  const id = name === 'stream-search' ? name : 'opportunity-' + name
  const selector = name === 'streams' ? 'gcds-checkboxes' : `gcds-input[input-id="${id}"]`
  dialog.value?.querySelector(selector)?.shadowRoot?.querySelector('input')?.focus()
}
const titles = ['en', 'fr'] as const
const dates = ['opensAt', 'closesAt'] as const
const needsDates = computed(() => Boolean(selected.value?.context.opensAt || draft.opensAt.trim() || draft.closesAt.trim()))
const schedule = computed(() => opportunityWindow.safeParse({ opensAt: draft.opensAt.trim(), closesAt: draft.closesAt.trim() }))
const invalidWindow = computed(() => attempted.value && needsDates.value && !schedule.value.success)
const windowErrorField = computed(() => z.iso.datetime().safeParse(draft.opensAt.trim()).success ? 'closesAt' : 'opensAt')
function invalidTitle(key: 'en' | 'fr') {
  return attempted.value && !fundingFields.shape.title.shape[key].safeParse(draft[key]).success
}
function hasName(title: OptionTitle) {
  return Boolean(title.en.trim() || title.fr.trim())
}
async function updateRows(group: Exclude<MetadataGroup, 'funder'>, removeIndex?: number) {
  const rows = names[group]
  if (removeIndex === undefined) rows.push({ en: '', fr: '' })
  else rows.splice(removeIndex, 1)
  await nextTick()
  requestAnimationFrame(() => focusField(group + '-' + Math.min(removeIndex ?? rows.length - 1, rows.length - 1) + '-en'))
}
const nameErrors = computed(() => {
  const errors = new Map<string, string>()
  if (!attempted.value) return errors
  for (const group of metadataGroups) {
    const seen = new Set<string>()
    names[group].forEach((title, index) => {
      if (!hasName(title)) return
      const prefix = group + '-' + index + '-'
      for (const lang of titles) {
        if (!fundingFields.shape.title.shape[lang].safeParse(title[lang]).success) errors.set(prefix + lang, metadata.value.missing)
      }
      const key = opportunityOptionKey(title)
      if (seen.has(key)) errors.set(prefix + 'en', metadata.value.duplicate)
      seen.add(key)
    })
  }
  return errors
})
async function readInformation() {
  const applicants = await Promise.all(names.applicants.filter(hasName).map(opportunityOption))
  const regions = await Promise.all(names.regions.filter(hasName).map(opportunityOption))
  const funder = names.funder.find(hasName)
  const cents = maximumCents.value ?? undefined
  if (!applicants.length && !regions.length && !funder && cents === undefined) return undefined
  return {
    applicants: applicants.length ? applicants : undefined,
    regions: regions.length ? regions : undefined,
    funder: funder ? await opportunityOption(funder) : undefined,
    maximumCents: cents,
  }
}
async function save() {
  if (!catalogue.value || !props.writable || write.busy.value) return
  attempted.value = true
  const title = fundingFields.shape.title.safeParse({ en: draft.en, fr: draft.fr })
  const invalidName = nameErrors.value.keys().next().value
  if (!title.success || !draft.streamIds.length || invalidWindow.value || invalidName || maximumCents.value === null) {
    await nextTick()
    const invalid = titles.find(invalidTitle)
    if (invalid) focusField(invalid)
    else if (!draft.streamIds.length) focusField(options.value.length ? 'streams' : 'stream-search')
    else if (invalidWindow.value) focusField(windowErrorField.value)
    else focusField(invalidName ?? 'maximum')
    return
  }
  const result = await write.run(async () => {
    const id = selected.value?.id ?? (allocatedId ??= await allocateAdminRecordId(props.agencyId))
    return adminRequest(opportunityPath, sharedOpportunity, { method: 'PUT', body: {
      id, expectedRevision: selected.value?.revision ?? 0, title: title.data,
      streamIds: draft.streamIds, window: schedule.value.data, information: await readInformation(),
    } })
  })
  if (!result) {
    await nextTick()
    dialog.value?.scrollTo(0, 0)
    return
  }
  items.value = [result, ...items.value.filter(item => item.id !== result.id)]
  saved.value = true
  await nextTick()
  list.value?.reveal(result.id)
  dialog.value?.close()
}
</script>

<template>
  <p v-if="read.busy.value" role="status">{{ copy.loading }}</p>
  <AdminRequestError :code="read.failure.value" />
  <gcds-button v-if="read.failure.value || write.failure.value === 'conflict'" :lang="locale" button-role="secondary"
    :disabled="read.busy.value" @gcdsClick="load">{{ funding.reloadCatalogue }}</gcds-button>
  <template v-if="catalogue && !read.failure.value">
    <p v-if="saved" role="status">{{ copy.opportunitySaved }}</p>
    <FundingCatalogueList ref="list" :items="opportunities" kind="opportunity" :locale="locale" :empty="copy.noOpportunities" :page-size="25">
      <template v-if="writable" #actions>
        <p v-if="!streams.length">{{ copy.createStreamFirst }}
          <NuxtLink :to="localePath('/funding?view=catalogue&agency=' + agencyId)">{{ copy.fundingCatalogueTitle }}</NuxtLink>
        </p>
        <gcds-button v-else type="button" :lang="locale" :disabled="read.busy.value" @gcdsClick="open()">{{ copy.addOpportunity }}</gcds-button>
      </template>
      <template #record-actions="{ id }">
        <div class="production-actions">
          <gcds-button v-if="writable" :key="opportunitiesById.get(id)?.context.title[locale]" type="button" size="small" button-role="secondary" :lang="locale"
            :aria-label="copy.edit + ' · ' + opportunitiesById.get(id)?.context.title[locale]" @gcdsClick="open(id)">{{ copy.edit }}</gcds-button>
          <template v-if="opportunitiesById.get(id)?.context.opensAt">
            <NuxtLink :to="contextPath('organizations', id)">{{ copy.openLinks }}</NuxtLink>
            <NuxtLink :to="contextPath('forms', id)">{{ copy.streamPublishForms }}</NuxtLink>
          </template>
          <span v-else-if="writable">{{ copy.opportunitySchedule }}</span>
        </div>
      </template>
    </FundingCatalogueList>
  </template>
  <dialog v-if="writable" ref="dialog" aria-labelledby="opportunity-heading" @cancel="write.busy.value && $event.preventDefault()">
    <h2 id="opportunity-heading">{{ selected ? copy.editOpportunity : copy.addOpportunity }}</h2>
    <form class="production-form" novalidate :aria-busy="write.busy.value" @submit.prevent.stop="save">
      <p v-if="write.failure.value === 'conflict'" role="alert">{{ funding.reloadConflict }}</p>
      <AdminRequestError v-else :code="write.failure.value" />
      <gcds-input v-for="key in titles" :key="key" :name="key" :input-id="'opportunity-' + key" :lang="locale"
        :label="key === 'en' ? funding.english : funding.french" required maxlength="120" validate-on="other" :disabled="write.busy.value"
        :error-message="invalidTitle(key) ? funding.required : ''" :value="draft[key]" @gcdsInput="draft[key] = adminInput($event)" />
      <p v-if="missingStreams">{{ copy.reassignStreams }}</p>
      <gcds-input v-if="streams.length > 10" input-id="stream-search" name="stream-search" :label="copy.searchProgramsAndStreams"
        :lang="locale" validate-on="other" :value="streamSearch" :disabled="write.busy.value"
        :error-message="attempted && !draft.streamIds.length && !options.length ? copy.chooseStreams : ''" @gcdsInput="streamSearch = adminInput($event)" />
      <gcds-error-message v-if="attempted && !draft.streamIds.length && options.length" role="alert"
        message-id="opportunity-streams" :lang="locale">{{ copy.chooseStreams }}</gcds-error-message>
      <gcds-checkboxes v-if="options.length" :key="streamSearch" name="streams" :lang="locale" :legend="copy.opportunityStreams"
        :options="JSON.stringify(options)" :value.prop="visibleSelections" required validate-on="other" :disabled="write.busy.value"
        :aria-invalid="attempted && !draft.streamIds.length" @gcdsChange="selectStreams" />
      <p v-else role="status">{{ copy.noFundingMatches }}</p>
      <p v-if="!selected?.context.opensAt">{{ copy.opportunitySchedule }}</p>
      <gcds-input v-for="key in dates" :key="key" :name="key" :input-id="'opportunity-' + key" :lang="locale"
        :label="copy[key]" :hint="copy.dateHint" :value="draft[key]" :required="needsDates" :disabled="write.busy.value"
        validate-on="other" :error-message="invalidWindow && key === windowErrorField ? copy.invalidWindow : ''" @gcdsInput="draft[key] = adminInput($event)" />
      <p>{{ metadata.bilingual }}</p>
      <template v-for="group in metadataGroups" :key="group">
        <gcds-fieldset v-for="(row, index) in names[group]" :key="index" :lang="locale" legend-size="h3"
          :legend="metadata[group] + (names[group].length > 1 ? ' ' + (index + 1) : '')">
          <div class="metadata-fields">
            <gcds-input v-for="lang in titles" :key="lang" :name="group + '-' + index + '-' + lang"
              :input-id="'opportunity-' + group + '-' + index + '-' + lang" :lang="locale" :label="metadata[lang]"
              :value="row[lang]" :required="hasName(row)" maxlength="120" validate-on="other" :disabled="write.busy.value"
              :error-message="nameErrors.get(group + '-' + index + '-' + lang) ?? ''" @gcdsInput="row[lang] = adminInput($event)" />
            <gcds-button v-if="group !== 'funder' && names[group].length > 1" type="button" :lang="locale" size="small"
              button-role="secondary" :disabled="write.busy.value" @gcdsClick="updateRows(group, index)">
              {{ metadata.remove[group] }} {{ index + 1 }}
            </gcds-button>
          </div>
        </gcds-fieldset>
        <gcds-button v-if="group !== 'funder' && names[group].length < 50" type="button" :lang="locale" size="small"
          button-role="secondary" :disabled="write.busy.value" @gcdsClick="updateRows(group)">{{ metadata.add[group] }}</gcds-button>
      </template>
      <gcds-input input-id="opportunity-maximum" name="maximum" :label="metadata.maximum" :hint="funding.amountHint" :lang="locale"
        :value="maximum" :disabled="write.busy.value" validate-on="other" @gcdsInput="maximum = adminInput($event)"
        :error-message="attempted && maximumCents === null ? funding.invalidAmount : ''" />
      <div class="dialog-actions">
        <gcds-button type="submit" :disabled="write.busy.value" :lang="locale">{{ copy.saveOpportunity }}</gcds-button>
        <gcds-button type="button" button-role="secondary" :disabled="write.busy.value" :lang="locale" @gcdsClick="dialog?.close()">{{ t('cancel') }}</gcds-button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.metadata-fields { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gcds-spacing-200); }
.production-actions { flex-wrap: wrap; }
gcds-checkboxes { display: block; max-block-size: 20rem; overflow: auto; padding: .25rem; }
</style>

<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import type { RecordKind } from '@gcs-ssc-portal-portail/record-ids'
import { recordPath } from '~/domain/applicant-business'
import type { ApplicantPublication } from '~/domain/applicant-business'

const props = defineProps<{
  items: ApplicantPublication[]
  kind: 'agreement' | 'opportunity'
  organizationId: string
}>()
const route = useRoute()
const router = useRouter()
const { locale, t, portalPath } = usePortalLocale()
const isAgreement = computed(() => props.kind === 'agreement')
const query = computed(() => typeof route.query.q === 'string' ? route.query.q : '')
const keyword = ref(query.value)
watch(query, value => { if (value !== keyword.value) keyword.value = value })
const sort = computed(() => route.query.sort === 'closing' || route.query.sort === 'name' ? route.query.sort : isAgreement.value ? 'name' : 'opening')
const date = (value: string) => new Date(value).toLocaleDateString(locale.value, { dateStyle: 'long', timeZone: 'UTC' })
type Choice = { value: string; label: string }
type Facet = { key: string; label: string; values: (item: ApplicantPublication) => Choice[] }
const currencyLocale = computed(() => locale.value === 'fr' ? 'fr-CA' : 'en-CA')
const localized = (kind: RecordKind, options: { id: string; title: { en: string; fr: string } }[] = []) =>
  options.map(option => ({ value: displayRecordId(kind, option.id), label: option.title[locale.value] }))
const amountBands = computed(() => {
  const wholeDollars = new Intl.NumberFormat(currencyLocale.value, { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 })
  const first = wholeDollars.format(50000)
  const second = wholeDollars.format(100000)
  return [
    { value: 'up-to-50k', ceiling: 5000000, label: t(first + ' or less', first + ' ou moins') },
    { value: '50k-to-100k', ceiling: 10000000, label: t('Over ' + first + ' to ' + second, 'Plus de ' + first + ' jusqu’à ' + second) },
    { value: 'over-100k', ceiling: Infinity, label: t('Over ' + second, 'Plus de ' + second) },
  ]
})
const facets = computed<Facet[]>(() => isAgreement.value ? [
  {
    key: 'program', label: t('Program', 'Programme'),
    values: item => item.context.program
      ? [{ value: displayRecordId('agency', item.agencyId) + '.' + displayRecordId('program', item.context.program.id), label: item.context.program.title[locale.value] }] : [],
  },
  {
    key: 'stream', label: t('Stream', 'Volet'),
    values: item => item.context.streamId && item.context.streamTitle
      ? [{ value: displayRecordId('agency', item.agencyId) + '.' + displayRecordId('stream', item.context.streamId), label: item.context.streamTitle[locale.value] }] : [],
  },
  {
    key: 'funder', label: t('Funding organization', 'Organisme de financement'),
    values: item => item.fundingOrganization
      ? localized('agency', [{ id: item.agencyId, title: item.fundingOrganization }]) : [],
  },
] : [
  { key: 'applicants', label: t('Who can apply', 'Qui peut présenter une demande'), values: item => localized('record', item.context.information?.applicants) },
  { key: 'regions', label: t('Location', 'Lieu'), values: item => localized('record', item.context.information?.regions) },
  { key: 'funders', label: t('Funding organization', 'Organisme de financement'),
    values: item => item.context.information?.funder ? localized('agency', [item.context.information.funder]) : [] },
  { key: 'amounts', label: t('Maximum funding amount', 'Montant maximal du financement'), values: item => {
    const maximum = item.context.information?.maximumCents
    const band = maximum === undefined ? undefined : amountBands.value.find(option => maximum <= option.ceiling)
    return band ? [band] : []
  } },
])
function selected(key: string) {
  const value = route.query[key]
  return Array.isArray(value) ? value.filter(item => typeof item === 'string') : typeof value === 'string' ? [value] : []
}
const groups = computed(() => facets.value.map(({ key, label, values }) => {
  const options = new Map<string, { value: string; label: string }>()
  for (const item of props.items) {
    for (const choice of values(item)) options.set(choice.value, choice)
  }
  return { key, label, options: [...options.values()], selected: selected(key) }
}))
function facts(item: ApplicantPublication): [string, string][] {
  const metadata: [string, string][] = []
  if (item.context.kind === 'agreement') {
    metadata.push([t('Agreement reference', 'Référence de l’entente'), item.context.agreementNumber ?? displayRecordId('agreement', item.link.contextId)])
  }
  for (const { key, label, values } of facets.value) {
    const choices = values(item)
    const maximum = item.context.information?.maximumCents
    if (key === 'amounts' && maximum !== undefined) metadata.push([label, new Intl.NumberFormat(currencyLocale.value, { style: 'currency', currency: 'CAD' }).format(maximum / 100)])
    else if (choices.length) metadata.push([label, choices.map(choice => choice.label).join(', ')])
  }
  metadata.push([t('Opens', 'Ouverture'), date(item.context.opensAt)], [t('Closes', 'Clôture'), date(item.context.closesAt)])
  return metadata
}
const matches = computed(() => {
  const match = keyword.value.trim().toLocaleLowerCase(locale.value)
  return props.items.filter(item => {
    const context = item.context
    const labels = [context.title.en, context.title.fr, context.program?.title.en, context.program?.title.fr,
      context.streamTitle?.en, context.streamTitle?.fr, context.information?.summary?.en, context.information?.summary?.fr, ...facts(item).map(([, value]) => value)]
    return labels.some(value => value?.toLocaleLowerCase(locale.value).includes(match))
      && facets.value.every(({ key, values }) => {
        const choices = selected(key)
        return !choices.length || values(item).some(value => choices.includes(value.value))
      })
  }).sort((left, right) => {
    if (sort.value === 'closing') return left.context.closesAt.localeCompare(right.context.closesAt)
    if (sort.value === 'opening') return right.context.opensAt.localeCompare(left.context.opensAt)
    return left.context.title[locale.value].localeCompare(right.context.title[locale.value], locale.value)
  })
})
function change(key: string, value: string | string[] | undefined) {
  void router.replace({ query: { ...route.query, q: keyword.value || undefined, [key]: value } })
}
function search(value: string) {
  keyword.value = value
  change('q', value || undefined)
}
function setSort(event: Event) {
  if (event instanceof CustomEvent && typeof event.detail === 'string') change('sort', event.detail)
}
function clear() {
  keyword.value = ''
  void router.replace({ query: { ...route.query, q: undefined, sort: undefined, ...Object.fromEntries(facets.value.map(({ key }) => [key, undefined])) } })
}
function destination(item: ApplicantPublication) {
  return {
    ...portalPath(recordPath(item)),
    query: { ...route.query, ...portalPath(recordPath(item), { organization: props.organizationId, agency: item.agencyId }).query },
  }
}
</script>

<template>
  <CatalogueBrowse :locale="locale" :model-value="keyword" search-id="catalogue-search"
    :search-label="isAgreement ? t('Search agreements', 'Rechercher des ententes') : t('Search opportunities', 'Rechercher des occasions')"
    :collapsed="isAgreement" :result-count="matches.length"
    :count-label="isAgreement ? t('Agreements found', 'Ententes trouvées') : t('Opportunities found', 'Occasions trouvées')"
    :filter-label="isAgreement ? t('Filter agreements', 'Filtrer les ententes') : t('Filter opportunities', 'Filtrer les occasions')"
    :groups="groups" @update:model-value="search" @clear="clear" @change="change">
    <template #sort>
      <gcds-select select-id="catalogue-sort" name="catalogue-sort" :label="t('Sort by', 'Trier par')" :lang="locale"
        :value="sort" @gcdsChange="setSort">
        <option value="name">{{ isAgreement ? t('Agreement name', 'Nom de l’entente') : t('Opportunity name', 'Nom de l’occasion') }}</option>
        <option v-if="!isAgreement" value="opening">{{ t('Opening date', 'Date d’ouverture') }}</option>
        <option value="closing">{{ t('Closing date', 'Date de clôture') }}</option>
      </gcds-select>
    </template>
    <p v-if="!items.length">
      {{ isAgreement
        ? t('No agreements are available to you for this organization.', 'Aucune entente ne vous est accessible pour cette organisation.')
        : t('No funding opportunities are available to you for this organization.', 'Aucune occasion de financement ne vous est accessible pour cette organisation.') }}
    </p>
    <p v-else-if="!matches.length">
      {{ isAgreement
        ? t('No agreements match your search. Try a different keyword or clear the filters.', 'Aucune entente ne correspond à votre recherche. Essayez un autre mot-clé ou effacez les filtres.')
        : t('No opportunities match your search. Try a different keyword or clear the filters.', 'Aucune occasion ne correspond à votre recherche. Essayez un autre mot-clé ou effacez les filtres.') }}
    </p>
    <CatalogueResult v-for="item in matches" :key="item.publicationId" :title="item.context.title[locale]"
      :description="item.context.information?.summary?.[locale]" :facts="facts(item)" :to="destination(item)"
      :status="!isAgreement && Date.parse(item.context.closesAt) <= Date.now() ? t('Closed', 'Fermé') : undefined" />
  </CatalogueBrowse>
</template>

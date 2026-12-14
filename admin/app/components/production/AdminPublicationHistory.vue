<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import type { PortalOrganization, PublicationEntry } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const props = defineProps<{ entries: PublicationEntry[]; organizations: PortalOrganization[] }>()
const { locale } = useLocale()
const copy = computed(() => productionCopy[locale.value])
const date = computed(() => new Intl.DateTimeFormat(locale.value + '-CA', { dateStyle: 'long', timeStyle: 'short' }))

function organizationName(id: string) {
  return props.organizations.find(organization => organization.id === id)?.name ?? displayRecordId('organization', id)
}
</script>

<template>
  <h2>{{ copy.publicationHistory }}</h2>
  <ul class="production-records">
    <li v-for="item in entries" :key="item.publicationId">
      <h3>{{ organizationName(item.payload.link.organizationId) }}</h3>
      <p>{{ displayRecordId('publication', item.publicationId) }}<br>{{ copy.contexts }} · {{ copy.revision }} {{ item.payload.contextRevision }}<br>
        {{ copy.portalOrganization }} · {{ copy.revision }} {{ item.payload.link.revision }}</p>
      <template v-for="bundle in item.payload.bundles" :key="bundle.subject">
        <h4>{{ copy[bundle.subject] }}</h4>
        <ol>
          <li v-for="form in bundle.forms" :key="form.formId">{{ form.definition.title[locale] }} · {{ copy.revision }} {{ form.revision }}</li>
        </ol>
      </template>
      <p>{{ copy.publishedOn }} <time :datetime="item.publishedAt">{{ date.format(new Date(item.publishedAt)) }}</time></p>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import SurveyRenderer from '../../../../shared/forms/components/SurveyRenderer.vue'
import { reportCheckValue } from '~/domain/opportunityReports'
import type { ReportDetail } from '~/domain/opportunityReports'
import { reportCopy } from '~/locales/opportunityReports'

defineProps<{ record: ReportDetail }>()
const { locale } = useLocale()
const copy = computed(() => reportCopy[locale.value])

function singlePage(definition: ReportDetail['items'][number]['definition']) {
  const [page] = definition.pages
  if (definition.pages.length === 1 && page && (!definition.designer || page.title[locale.value] === definition.title[locale.value])) {
    return page.id
  }
}
</script>

<template>
  <template v-if="record.applicationChecks">
    <h3>{{ copy.checksTitle }}</h3>
    <dl>
      <template v-for="(value, key) in record.applicationChecks" :key="key">
        <div v-if="value !== undefined">
          <dt>{{ copy[key] }}</dt>
          <dd>{{ reportCheckValue(value, locale) }}</dd>
        </div>
      </template>
    </dl>
  </template>
  <section v-for="item in record.items" :key="item.formId">
    <h2>{{ item.definition.title[locale] }} · {{ displayRecordId('form', item.formId) }} · {{ copy.revision }} {{ item.formRevision }}</h2>
    <SurveyRenderer readonly show-evidence-details :definition="item.definition" :model-value="item.answers"
      :page-id="singlePage(item.definition)" :locale="locale" />
  </section>
</template>

<style scoped>
h2 { font: var(--gcds-heading-h4-desktop); }
dt { font-weight: 700; }
dd { margin: .5rem 0 1rem; white-space: pre-wrap; }
@media (width < 48em) {
  h2 { font: var(--gcds-heading-h4-mobile); }
}
</style>

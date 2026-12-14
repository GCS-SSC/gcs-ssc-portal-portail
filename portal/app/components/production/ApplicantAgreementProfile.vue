<script setup lang="ts">
import { centsText, parseMoneyDraft } from '@gcs-ssc-portal-portail/forms'
import { formatMoney } from '@gcs-ssc-portal-portail/forms/money'
import type { ApplicantPublication } from '~/domain/applicant-business'

const props = defineProps<{ publication: ApplicantPublication }>()
const { locale, t } = usePortalLocale()
const context = computed(() => props.publication.context)
const date = (value: string) => new Date(value).toLocaleDateString(locale.value, { dateStyle: 'long', timeZone: 'UTC' })
const facts = computed(() => [
  { label: t('Program', 'Programme'), value: context.value.program?.title[locale.value] },
  { label: t('Stream', 'Volet'), value: context.value.streamTitle?.[locale.value] },
  { label: t('Opens', 'Ouverture'), value: date(context.value.opensAt) },
  { label: t('Closes', 'Clôture'), value: date(context.value.closesAt) },
].filter(fact => fact.value))
const columns = computed(() => [
  { field: 'year', header: t('Fiscal year beginning', 'Début de l’exercice'), rowHeader: true },
  { field: 'budget', header: t('Budget', 'Budget') },
  { field: 'claimed', header: t('Already claimed', 'Déjà réclamé') },
  { field: 'remaining', header: t('Remaining balance', 'Solde disponible') },
])
const data = computed(() => (context.value.financial ?? []).map(({ balance }) => {
  const budget = parseMoneyDraft(balance.agreementValue)
  const claimed = parseMoneyDraft(balance.alreadyClaimed)
  return {
    year: date(balance.periodStart + '-01T00:00:00Z'),
    budget: formatMoney(balance.agreementValue, locale.value, balance.currency),
    claimed: formatMoney(balance.alreadyClaimed, locale.value, balance.currency),
    remaining: budget.kind === 'valid' && claimed.kind === 'valid'
      ? formatMoney(centsText(budget.cents - claimed.cents), locale.value, balance.currency) : '—',
  }
}))
</script>

<template>
  <section>
    <gcds-heading tag="h2" margin-top="0">{{ t('Agreement profile', 'Profil de l’entente') }}</gcds-heading>
    <dl class="funding-facts">
      <div v-for="fact in facts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
    </dl>
    <template v-if="data.length">
      <gcds-heading tag="h3">{{ t('Financial breakdown', 'Ventilation financière') }}</gcds-heading>
      <WorkspaceTable mode="plain" :locale="locale" :caption="t('Financial breakdown', 'Ventilation financière')"
        :columns="columns" :rows="data" />
    </template>
  </section>
</template>

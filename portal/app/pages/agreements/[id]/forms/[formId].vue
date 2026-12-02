<script setup lang="ts">
import { agreements } from '~/fixtures/agreements'
import { designedAgreementFormId, designedAgreementId } from '~/fixtures/designed-forms'

const route = useRoute()
const { locale, portalPath } = usePortalLocale()
const agreement = computed(() => agreements.find(item => item.id === route.params.id))
const applicationId = computed(() => agreement.value?.id === designedAgreementId && route.params.formId === designedAgreementFormId
  ? designedAgreementFormId : undefined)
</script>

<template>
  <PortalFormWorkspace v-if="agreement" :application-id="applicationId" :agreement="agreement" />
  <template v-else>
    <DemoPageHeading :title="locale === 'fr' ? 'Entente indisponible' : 'Agreement unavailable'" />
    <NuxtLink :to="portalPath('/agreements')">{{ locale === 'fr' ? 'Retour aux ententes' : 'Back to agreements' }}</NuxtLink>
  </template>
</template>

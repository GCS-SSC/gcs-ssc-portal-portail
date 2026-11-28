<script setup lang="ts">
import { agreements } from '~/fixtures/agreements'
import { notificationAgreement } from '~/fixtures/notifications'

const { locale, portalPath } = usePortalLocale()
const { pending } = usePortalNotifications()
const title = 'Notifications'
const agreement = agreements.find(item => item.id === notificationAgreement)
const selected = ref<(typeof pending.value)[number]>()
const dialog = useTemplateRef('dialog')
const dates = computed(() => new Intl.DateTimeFormat(locale.value === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeZone: 'UTC' }))
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }
useHead({ title })

async function openRequest(item: (typeof pending.value)[number]) {
  selected.value = item
  await nextTick()
  dialog.value?.showModal()
}
</script>

<template>
  <PortalPageHeading :title="title" />
  <section aria-labelledby="pending-heading">
    <gcds-heading id="pending-heading" tag="h2">{{ t('Needs your attention', 'Requiert votre attention') }}</gcds-heading>
    <gcds-text v-if="!pending.length">{{ t('You have no pending notifications.', 'Vous n’avez aucune notification en attente.') }}</gcds-text>
    <ul v-else class="notification-list">
      <li v-for="item in pending" :key="item.id" class="notification-row">
        <div>
          <h3>{{ item.title[locale] }}</h3>
          <p>{{ agreement?.title[locale] }} · {{ item.subject[locale] }} · <time :datetime="item.date">{{ dates.format(new Date(item.date)) }}</time></p>
          <p>{{ item.message[locale] }}</p>
        </div>
        <NuxtLink v-if="item.destination" :to="portalPath(item.destination.path, item.destination.query)">
          {{ t('Respond to request', 'Répondre à la demande') }}<span class="notification-sr-only"> · {{ item.title[locale] }}</span>
        </NuxtLink>
        <PortalTextAction v-else @activate="openRequest(item)">
          {{ t('View request', 'Voir la demande') }}<span class="notification-sr-only"> · {{ item.title[locale] }}</span>
        </PortalTextAction>
      </li>
    </ul>
  </section>
  <dialog ref="dialog" aria-labelledby="notification-request-heading">
    <gcds-heading id="notification-request-heading" tag="h2">{{ selected?.title[locale] }}</gcds-heading>
    <gcds-text>{{ t('Simulated preview', 'Aperçu simulé') }} · {{ selected?.message[locale] }}</gcds-text>
    <gcds-button @gcdsClick="dialog?.close()">{{ t('Close', 'Fermer') }}</gcds-button>
  </dialog>
</template>

<style scoped>
.notification-list { padding: 0; margin: 0; list-style: none; }
.notification-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--gcds-spacing-100) var(--gcds-spacing-300);
  padding-block: var(--gcds-spacing-300);
  border-bottom: 1px solid var(--gcds-color-grayscale-300, #d6d9dc);
}
.notification-row h3 { font: var(--gcds-heading-h6-desktop); margin: 0; }
.notification-row p { font: var(--gcds-font-text-small); margin: var(--gcds-spacing-50) 0 0; }
</style>

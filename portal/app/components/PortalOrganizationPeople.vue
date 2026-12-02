<script setup lang="ts">
defineProps<{ section: 'invitations' | 'ownership' }>()
const { locale } = usePortalLocale()
const { canManage, ownerId, members, invitations, invite, acceptInvitation, transferOwnership } = usePortalPeoplePreview()
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }

const name = ref('')
const targetId = ref('')
const feedback = ref<Record<'en' | 'fr', string>>()
const invalidName = ref(false)
const dialog = useTemplateRef('transferDialog')
const status = useTemplateRef('status')
const owner = computed(() => members.value.find(member => member.id === ownerId.value))
const candidates = computed(() => members.value.filter(member => member.id !== ownerId.value))
const target = computed(() => candidates.value.find(member => member.id === targetId.value))
const transferHeading = computed(() => t('Transfer ownership', 'Transférer la propriété'))

function sendInvitation() {
  const recipient = name.value.trim()
  invalidName.value = !invite(recipient)
  if (invalidName.value) return
  feedback.value = {
    en: `Invitation created for ${recipient} (simulated).`,
    fr: `Invitation créée pour ${recipient} (simulation).`
  }
  name.value = ''
}

async function accept(id: string, recipient: string) {
  if (!acceptInvitation(id)) return
  feedback.value = {
    en: `${recipient} joined the organization. You are now viewing the portal as this person.`,
    fr: `${recipient} a rejoint l’organisation. Vous utilisez maintenant le portail en tant que cette personne.`
  }
  await nextTick()
  status.value?.focus()
}

async function confirmTransfer() {
  const recipient = target.value
  if (!recipient || !transferOwnership(recipient.id)) return
  dialog.value?.close()
  targetId.value = ''
  feedback.value = {
    en: `${recipient.name} is now the organization owner (simulated).`,
    fr: `${recipient.name} est maintenant propriétaire de l’organisation (simulation).`
  }
  await nextTick()
  status.value?.focus()
}
</script>

<template>
  <div class="organization-people">
    <p v-if="section === 'ownership' && owner">{{ t('Organization owner', 'Propriétaire de l’organisation') }}: <strong>{{ owner.name }}</strong></p>
    <p v-if="feedback" ref="status" role="status" tabindex="-1">{{ feedback[locale] }}</p>

    <template v-if="canManage">
      <div v-if="section === 'invitations'">
        <p>{{ t('Create a demo invitation using a fictional name. No email is sent.', 'Créez une invitation de démonstration avec un nom fictif. Aucun courriel n’est envoyé.') }}</p>
        <form class="organization-form" novalidate @submit.prevent="sendInvitation">
          <gcds-input :lang="locale" input-id="invite-person-name" name="invite-name"
            :label="t('Full name', 'Nom complet')" required :maxlength="100" validate-on="other"
            :value="name" :error-message="invalidName ? t('Enter a name of up to 100 characters.', 'Entrez un nom d’au plus 100 caractères.') : ''"
            @gcdsInput="name = $event.detail; invalidName = false" />
          <div><gcds-button :lang="locale" type="submit">{{ t('Create invitation', 'Créer une invitation') }}</gcds-button></div>
        </form>

        <template v-if="invitations.length">
          <h4>{{ t('Pending invitations', 'Invitations en attente') }}</h4>
          <p>{{ t('Simulate acceptance to add the person to the organization and switch to their demo session.', 'Simulez l’acceptation pour ajouter la personne à l’organisation et passer à sa session de démonstration.') }}</p>
          <ul class="invitation-list">
            <li v-for="item in invitations" :key="item.id">
              <span>{{ item.name }}</span>
              <gcds-button :lang="locale" size="small" button-role="secondary" @gcdsClick="accept(item.id, item.name)">
                {{ t('Simulate acceptance', 'Simuler l’acceptation') }}<span class="notification-sr-only"> · {{ item.name }}</span>
              </gcds-button>
            </li>
          </ul>
        </template>
      </div>

      <div v-else>
        <p>{{ t('Choose an existing member. They will become the owner, and you will become a member. Agreement permissions stay the same.', 'Choisissez un membre actuel. Cette personne deviendra propriétaire et vous deviendrez membre. Les permissions liées aux ententes resteront les mêmes.') }}</p>
        <form class="organization-form" novalidate @submit.prevent="target && dialog?.showModal()">
          <gcds-select :lang="locale" select-id="new-organization-owner" name="new-owner"
            :label="t('New owner', 'Nouveau propriétaire')" :value="targetId" validate-on="other" @gcdsChange="targetId = $event.detail">
            <option value="">{{ t('Select a member', 'Sélectionnez un membre') }}</option>
            <option v-for="member in candidates" :key="member.id" :value="member.id">{{ member.name }}</option>
          </gcds-select>
          <div><gcds-button :lang="locale" type="submit" button-role="secondary" :disabled="!target">{{ transferHeading }}</gcds-button></div>
        </form>
      </div>

      <dialog v-if="section === 'ownership'" ref="transferDialog" aria-labelledby="confirm-ownership-title">
        <gcds-heading id="confirm-ownership-title" tag="h2">{{ transferHeading }}</gcds-heading>
        <p v-if="target">{{ t(`Transfer ownership to ${target.name}? They will manage people and permissions for this organization.`, `Transférer la propriété à ${target.name}? Cette personne gérera les membres et les permissions de cette organisation.`) }}</p>
        <div class="transfer-actions">
          <gcds-button :lang="locale" button-role="secondary" @gcdsClick="dialog?.close()">{{ t('Cancel', 'Annuler') }}</gcds-button>
          <gcds-button :lang="locale" @gcdsClick="confirmTransfer">{{ t('Confirm transfer', 'Confirmer le transfert') }}</gcds-button>
        </div>
      </dialog>
    </template>
    <p v-else>{{ section === 'invitations'
      ? t('The organization owner can invite people.', 'Le propriétaire de l’organisation peut inviter des personnes.')
      : t('The organization owner can transfer ownership to another member.', 'Le propriétaire de l’organisation peut transférer la propriété à un autre membre.') }}</p>
  </div>
</template>

<style scoped>
h4 { font: var(--gcds-font-h6); margin-block-start: var(--gcds-spacing-300); }
p { max-width: 65ch; }
.organization-form { display: grid; gap: var(--gcds-spacing-200); max-width: 36rem; }
.invitation-list { list-style: none; padding: 0; max-width: 36rem; }
.invitation-list li, .transfer-actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--gcds-spacing-200); }
.invitation-list li { justify-content: space-between; border-block-start: 1px solid #d6d9dd; padding-block: var(--gcds-spacing-100); }
</style>

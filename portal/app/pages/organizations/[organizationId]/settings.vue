<script setup lang="ts">
import { demoLoginAlias } from '~/domain'
import { levelSchema } from '~/domain/models'
import type { Organization, Membership, Grant } from '~/domain/models'
const portal = usePortal()
const route = useRoute()
const { locale, localize, localePath } = useLocale()
const text = (en: string, fr: string) => locale.value === 'fr' ? fr : en
const activeId = computed(() => typeof route.params.organizationId === 'string' ? route.params.organizationId : '')
const available = computed(() => portal.organizations.value.some(item => item.id === activeId.value))
const organization = computed(() => portal.organization.value?.id === activeId.value ? portal.organization.value : undefined)
function sectionPath(hash: string) { return { path: route.path, query: route.query, hash } }
async function focusSection() {
  await nextTick()
  const target = route.hash === '#people-heading' || route.hash === '#permissions-heading'
    ? document.getElementById(route.hash.slice(1))
    : route.hash ? null : document.getElementById('main-content')
  target?.focus({ preventScroll: true })
}
function refocusSection(event: MouseEvent, hash: string) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || route.hash !== hash) return
  const link = event.currentTarget
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
  void focusSection()
}
watch([() => route.hash, () => organization.value?.id], focusSection, { flush: 'post' })
onMounted(focusSection)
const people = computed(() => portal.state.value.memberships.filter(item => item.organizationId === activeId.value))
const invitations = computed(() => portal.state.value.invitations.filter(item => item.organizationId === activeId.value))
const grants = computed(() => portal.state.value.grants.filter(item => item.organizationId === activeId.value))
const agreements = computed(() => portal.state.value.agreements.filter(item => item.organizationId === activeId.value))
const inviteName = ref('')
const invitePersonId = ref('')
const inviteRole = ref<'member' | 'admin'>('member')
const selectedPerson = ref('')
const selectedScope = ref('application')
const selectedSubject = ref('')
const selectedLevel = ref('viewer')
const feedback = ref<{ kind: 'success' | 'error'; en: string; fr: string } | null>(null)
const invitationAttempted = ref(false)
const grantAttempted = ref(false)
const removeTarget = ref<Membership | null>(null)
const dialog = ref<HTMLDialogElement | null>(null)
let removeOpener: HTMLElement | null = null
const subjects = computed(() => {
  if (selectedScope.value === 'application') {
    const ids = portal.state.value.opportunities.map(item => item.subjectId)
    return portal.state.value.subjects.filter(item => ids.includes(item.id))
  }
  const agreement = agreements.value.find(item => item.id === selectedScope.value)
  return portal.state.value.subjects.filter(item => agreement?.subjectIds.includes(item.id))
})
watch([activeId, portal.ready], () => {
  feedback.value = null
  if (portal.ready.value && available.value && portal.organization.value?.id !== activeId.value) portal.switchOrganization(activeId.value)
  inviteName.value = ''; invitePersonId.value = ''; selectedPerson.value = ''; selectedScope.value = 'application'; invitationAttempted.value = false; grantAttempted.value = false
}, { immediate: true })
watch(subjects, values => { if (!values.some(item => item.id === selectedSubject.value)) selectedSubject.value = values[0]?.id ?? '' }, { immediate: true })
function value(event: Event) { return event instanceof CustomEvent && typeof event.detail === 'string' ? event.detail : '' }
function personName(personId: string) { return portal.state.value.people.find(item => item.id === personId)?.name ?? personId }
const personOptions = computed(() => people.value.map(membership => ({ key: membership.id, value: membership.personId, label: personName(membership.personId) })))
const scopeOptions = computed(() => [
  { value: 'application', label: text('Applications across this organization', 'Demandes dans cette organisation') },
  ...agreements.value.map(agreement => ({ value: agreement.id, label: `${agreement.reference} · ${localize(agreement.title)}` })),
])
const subjectOptions = computed(() => subjects.value.map(subject => ({ value: subject.id, label: localize(subject.label) })))
const availableRecipients = computed(() => portal.state.value.people.filter(person => !people.value.some(member => member.personId === person.id) && !invitations.value.some(invitation => invitation.status === 'pending' && invitation.personId === person.id)))
function roleLabel(role: Membership['role']) {
  return { owner: text('Owner', 'Propriétaire'), admin: text('Administrator', 'Administrateur'), member: text('Member', 'Membre') }[role]
}
function levelLabel(level: Grant['level']) { return { viewer: text('Viewer', 'Lecteur'), contributor: text('Contributor', 'Contributeur'), manager: text('Manager', 'Gestionnaire') }[level] }
function result(ok: boolean, en: string, fr: string) {
  feedback.value = ok ? { kind: 'success', en, fr } : { kind: 'error', en: 'This change could not be saved. Check your permissions and keep at least one organization owner.', fr: 'Ce changement n’a pas pu être enregistré. Vérifiez vos permissions et conservez au moins un propriétaire de l’organisation.' }
}
function saveProfile(profile: Pick<Organization, 'name' | 'registrationNumber' | 'address'>) { result(portal.updateOrganization(profile), 'Organization profile saved locally.', 'Profil de l’organisation enregistré localement.') }
function invite() {
  invitationAttempted.value = true
  const recipient = availableRecipients.value.find(person => person.id === invitePersonId.value)
  if (invitePersonId.value && !recipient) {
    feedback.value = { kind: 'error', en: 'Select an available demo person or create a new person.', fr: 'Sélectionnez un personnage disponible ou créez un personnage.' }; return
  }
  if (!recipient && !inviteName.value.trim()) return
  const invitation = portal.invite({ name: recipient?.name ?? inviteName.value.trim(), role: inviteRole.value, ...(recipient ? { personId: recipient.id } : {}) })
  result(Boolean(invitation), 'Local invitation created. Open its link below to accept as the invited persona. No email was sent.', 'Invitation locale créée. Ouvrez son lien ci-dessous pour l’accepter comme personnage invité. Aucun courriel n’a été envoyé.')
  if (invitation) { inviteName.value = ''; invitePersonId.value = ''; invitationAttempted.value = false }
}
function updateRole(membership: Membership, event: Event) {
  const role = value(event)
  if (role === 'owner' || role === 'admin' || role === 'member') {
    const saved = portal.updateMembership({ membershipId: membership.id, role })
    result(saved, 'Membership role saved locally.', 'Rôle d’adhésion enregistré localement.')
    const field = event.currentTarget
    if (!saved && field && 'value' in field) field.value = membership.role
  }
}
function saveGrant() {
  grantAttempted.value = true
  const level = levelSchema.safeParse(selectedLevel.value)
  if (!selectedPerson.value || !selectedSubject.value || !level.success) {
    feedback.value = { kind: 'error', en: 'Select a person, scope, subject and permission level.', fr: 'Sélectionnez une personne, une portée, un sujet et un niveau de permission.' }; return
  }
  const scope: Grant['scope'] = selectedScope.value === 'application' ? { kind: 'application' } : { kind: 'agreement', agreementId: selectedScope.value }
  result(portal.setGrant({ personId: selectedPerson.value, subjectId: selectedSubject.value, scope, level: level.data }), 'Business permission saved locally.', 'Permission métier enregistrée localement.')
}
function revoke(grant: Grant) { result(portal.setGrant({ personId: grant.personId, subjectId: grant.subjectId, scope: grant.scope, level: null }), 'Business permission removed locally.', 'Permission métier supprimée localement.') }
async function requestRemoval(membership: Membership, event: Event) {
  removeTarget.value = membership
  const host = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  const button = host?.shadowRoot?.querySelector('button')
  removeOpener = button instanceof HTMLElement ? button : host
  await nextTick()
  dialog.value?.showModal()
}
function closeRemoval() { dialog.value?.close(); removeTarget.value = null; removeOpener?.focus() }
function removePerson() {
  if (!removeTarget.value) return
  const ok = portal.removeMembership(removeTarget.value.id)
  closeRemoval()
  result(ok, 'Membership and business permissions removed locally.', 'Adhésion et permissions métier supprimées localement.')
}
</script>
<template>
  <div>
    <h1 class="page-heading">{{ text('Organization profile and people', 'Profil et personnes de l’organisation') }}</h1>
    <p><NuxtLink :to="localePath('/organizations')">{{ text('Your organizations', 'Vos organisations') }}</NuxtLink></p>
    <template v-if="organization && available">
      <gcds-error-message v-if="feedback?.kind === 'error'" message-id="organization-action-error" :lang="locale" role="alert">{{ localize(feedback) }}</gcds-error-message>
      <div role="status"><gcds-notice v-if="feedback?.kind === 'success'" class="feedback-notice" notice-role="success" :notice-title="text('Change saved locally', 'Modification enregistrée localement')" notice-title-tag="h2" :lang="locale"><p>{{ localize(feedback) }}</p></gcds-notice></div>
      <p class="organization-prose">{{ text('Changes are simulated and saved in this browser.', 'Les modifications sont simulées et enregistrées dans ce navigateur.') }}</p>
      <p class="organization-section-links"><NuxtLink :to="sectionPath('#people-heading')" @click.capture="refocusSection($event, '#people-heading')">{{ text('People', 'Personnes') }}</NuxtLink><NuxtLink v-if="portal.canManage.value" :to="sectionPath('#permissions-heading')" @click.capture="refocusSection($event, '#permissions-heading')">{{ text('Permissions', 'Permissions') }}</NuxtLink></p>
      <section aria-labelledby="profile-heading" class="organization-section">
        <h2 id="profile-heading" class="organization-section-heading">{{ text('Organization profile', 'Profil de l’organisation') }}</h2>
        <OrganizationProfileForm v-if="portal.canManage.value" :initial="organization" @save="saveProfile" />
        <dl v-else class="detail-list"><dt>{{ text('Name', 'Nom') }}</dt><dd>{{ localize(organization.name) }}</dd><dt>{{ text('Registration number', 'Numéro d’enregistrement') }}</dt><dd>{{ organization.registrationNumber }}</dd><dt>{{ text('Mailing address', 'Adresse postale') }}</dt><dd>{{ organization.address }}</dd></dl>
      </section>
      <section aria-labelledby="people-heading" class="organization-section">
        <h2 id="people-heading" class="organization-section-heading" tabindex="-1">{{ text('People', 'Personnes') }}</h2>
        <div class="record-list">
          <article v-for="membership in people" :key="membership.id" class="record-row member-row">
            <div><h3 class="organization-subheading">{{ personName(membership.personId) }}</h3><p class="metadata">{{ demoLoginAlias(membership.personId) }}</p><p>{{ roleLabel(membership.role) }}</p></div>
            <div v-if="portal.canManage.value" class="member-actions">
              <gcds-select :lang="locale" :select-id="`role-${membership.id}`" :name="`role-${membership.id}`" :label="text(`Role for ${personName(membership.personId)}`, `Rôle de ${personName(membership.personId)}`)" :value="membership.role" @gcdsChange="updateRole(membership, $event)"><option value="owner">{{ text('Owner', 'Propriétaire') }}</option><option value="admin">{{ text('Administrator', 'Administrateur') }}</option><option value="member">{{ text('Member', 'Membre') }}</option></gcds-select>
              <gcds-button button-role="danger" @gcdsClick="requestRemoval(membership, $event)">{{ text(`Remove ${personName(membership.personId)}`, `Retirer ${personName(membership.personId)}`) }}</gcds-button>
            </div>
          </article>
        </div>
      </section>
      <section v-if="portal.canManage.value" aria-labelledby="invite-heading" class="organization-section">
        <h2 id="invite-heading" class="organization-section-heading">{{ text('Invite a person', 'Inviter une personne') }}</h2>
        <p class="organization-prose">{{ text('Choose an existing demo person or create a fictional person for a local invitation link. No email address or password is stored.', 'Choisissez un personnage existant ou créez un personnage fictif pour un lien d’invitation local. Aucune adresse courriel ni aucun mot de passe n’est conservé.') }}</p>
        <form class="portal-form" novalidate @submit.prevent.stop="invite">
          <gcds-select :lang="locale" select-id="invite-person" name="invite-person" :label="text('Invitation recipient', 'Destinataire de l’invitation')" :value="invitePersonId" @gcdsChange="invitePersonId = value($event)"><option value="">{{ text('Create a new demo person', 'Créer un personnage de démo') }}</option><option v-for="person in availableRecipients" :key="person.id" :value="person.id">{{ person.name }} · {{ demoLoginAlias(person.id) }}</option></gcds-select>
          <gcds-input :lang="locale" v-if="!invitePersonId" validate-on="other" input-id="invite-name" name="invite-name" :label="text('Full name', 'Nom complet')" required :value="inviteName" :error-message="invitationAttempted && !inviteName.trim() ? text('Enter a name.', 'Entrez un nom.') : ''" @gcdsInput="inviteName = value($event)" />

          <gcds-select :lang="locale" select-id="invite-role" name="invite-role" :label="text('Membership role', 'Rôle d’adhésion')" :value="inviteRole" @gcdsChange="inviteRole = value($event) === 'admin' ? 'admin' : 'member'"><option value="member">{{ text('Member', 'Membre') }}</option><option value="admin">{{ text('Administrator', 'Administrateur') }}</option></gcds-select>
          <gcds-button type="submit">{{ text('Create local invitation', 'Créer une invitation locale') }}</gcds-button>
        </form>
      </section>
      <section v-if="portal.canManage.value" aria-labelledby="invitations-heading" class="organization-section">
        <h2 id="invitations-heading" class="organization-section-heading">{{ text('Invitations', 'Invitations') }}</h2>
        <p v-if="!invitations.length" class="empty-state">{{ text('No invitations yet.', 'Aucune invitation pour le moment.') }}</p>
        <ul v-else class="invitation-list"><li v-for="invitation in invitations" :key="invitation.id"><strong>{{ invitation.name }}</strong> ({{ demoLoginAlias(invitation.personId) }}) · {{ invitation.status === 'accepted' ? text('Accepted', 'Acceptée') : text('Pending', 'En attente') }} <NuxtLink v-if="invitation.status === 'pending'" :to="localePath(`/invitations/${invitation.id}`)">{{ text('Open local invitation', 'Ouvrir l’invitation locale') }}</NuxtLink></li></ul>
      </section>
      <section v-if="portal.canManage.value" aria-labelledby="permissions-heading" class="organization-section">
        <h2 id="permissions-heading" class="organization-section-heading" tabindex="-1">{{ text('Business permissions', 'Permissions métier') }}</h2>
        <p class="organization-prose">{{ text('Owners and administrators need explicit business permissions to read or submit records.', 'Les propriétaires et les administrateurs doivent avoir des permissions métier explicites pour consulter ou soumettre des dossiers.') }}</p>
        <form class="portal-form" novalidate @submit.prevent.stop="saveGrant">
          <gcds-select :lang="locale" select-id="grant-person" name="grant-person" validate-on="other" :error-message="grantAttempted && !selectedPerson ? text('Select a person.', 'Sélectionnez une personne.') : ''" :label="text('Person', 'Personne')" :hint="personOptions.find(option => option.value === selectedPerson)?.label" :value="selectedPerson" required @gcdsChange="selectedPerson = value($event)"><option value="">{{ text('Select a person', 'Sélectionnez une personne') }}</option><option v-for="option in personOptions" :key="option.key" :value="option.value">{{ option.label }}</option></gcds-select>
          <div class="organization-prose">
            <p><strong>{{ text('Applications:', 'Demandes :') }}</strong> {{ text('this organization and assigned subject, across opportunities.', 'cette organisation et le sujet attribué, pour toutes les occasions.') }}</p>
            <p><strong>{{ text('Agreement:', 'Entente :') }}</strong> {{ text('only the selected agreement and assigned subject in this organization.', 'seulement l’entente sélectionnée et le sujet attribué dans cette organisation.') }}</p>
          </div>
          <gcds-select :lang="locale" select-id="grant-scope" name="grant-scope" :label="text('Scope', 'Portée')" :hint="scopeOptions.find(option => option.value === selectedScope)?.label" :value="selectedScope" @gcdsChange="selectedScope = value($event)"><option v-for="option in scopeOptions" :key="option.value" :value="option.value">{{ option.label }}</option></gcds-select>
          <gcds-select :lang="locale" select-id="grant-subject" name="grant-subject" validate-on="other" :error-message="grantAttempted && !selectedSubject ? text('Select a subject.', 'Sélectionnez un sujet.') : ''" :label="text('Assigned subject', 'Sujet attribué')" :hint="subjectOptions.find(option => option.value === selectedSubject)?.label" :value="selectedSubject" required @gcdsChange="selectedSubject = value($event)"><option v-for="option in subjectOptions" :key="option.value" :value="option.value">{{ option.label }}</option></gcds-select>
          <ul class="organization-prose">
            <li><strong>{{ text('Viewer:', 'Lecteur :') }}</strong> {{ text('read records.', 'consulter les dossiers.') }}</li>
            <li><strong>{{ text('Contributor:', 'Contributeur :') }}</strong> {{ text('Viewer rights; create, edit and delete drafts; prepare follow-up responses.', 'droits du lecteur; créer, modifier et supprimer des brouillons; préparer des réponses de suivi.') }}</li>
            <li><strong>{{ text('Manager:', 'Gestionnaire :') }}</strong> {{ text('Contributor rights; submit records and send responses.', 'droits du contributeur; soumettre les dossiers et envoyer les réponses.') }}</li>
          </ul>
          <gcds-select :lang="locale" select-id="grant-level" name="grant-level" :label="text('Permission level', 'Niveau de permission')" :value="selectedLevel" @gcdsChange="selectedLevel = value($event)"><option value="viewer">{{ text('Viewer', 'Lecteur') }}</option><option value="contributor">{{ text('Contributor', 'Contributeur') }}</option><option value="manager">{{ text('Manager', 'Gestionnaire') }}</option></gcds-select>
          <gcds-button type="submit">{{ text('Save permission', 'Enregistrer la permission') }}</gcds-button>
        </form>
        <h3 class="organization-subheading">{{ text('Current permissions', 'Permissions actuelles') }}</h3>
        <p v-if="!grants.length" class="empty-state">{{ text('No business permissions assigned. Owners can assign explicit permissions above.', 'Aucune permission métier attribuée. Les propriétaires peuvent attribuer des permissions explicites ci-dessus.') }}</p>
        <div v-else class="record-list"><article v-for="grant in grants" :key="grant.id" class="record-row permission-row"><div><h4>{{ personName(grant.personId) }} · {{ levelLabel(grant.level) }}</h4><p>{{ localize(portal.state.value.subjects.find(subject => subject.id === grant.subjectId)?.label ?? { en: grant.subjectId, fr: grant.subjectId }) }}</p><p class="metadata">{{ grant.scope.kind === 'application' ? text('Applications across this organization', 'Demandes dans cette organisation') : agreements.find(agreement => grant.scope.kind === 'agreement' && agreement.id === grant.scope.agreementId)?.reference }}</p></div><gcds-button button-role="secondary" @gcdsClick="revoke(grant)">{{ text('Remove permission', 'Supprimer la permission') }}</gcds-button></article></div>
      </section>
      <p v-else class="metadata">{{ text('An organization owner or administrator can manage people and permissions.', 'Un propriétaire ou administrateur de l’organisation peut gérer les personnes et les permissions.') }}</p>
    </template>
    <p v-else class="empty-state">{{ text('This organization is unavailable to your current demo persona.', 'Cette organisation n’est pas accessible à votre personnage actuel.') }}</p>
    <dialog ref="dialog" class="organization-dialog" aria-labelledby="remove-person-title" @cancel.prevent="closeRemoval">
      <template v-if="removeTarget"><h2 id="remove-person-title">{{ text('Remove organization member?', 'Retirer un membre de l’organisation?') }}</h2><p>{{ text(`Remove ${personName(removeTarget.personId)} and their business permissions from this organization? Their submitted records remain. At least one owner must remain.`, `Retirer ${personName(removeTarget.personId)} et ses permissions métier de cette organisation? Ses dossiers soumis sont conservés. Au moins un propriétaire doit rester.`) }}</p><div class="form-actions"><gcds-button button-role="danger" @gcdsClick="removePerson">{{ text('Remove member', 'Retirer le membre') }}</gcds-button><gcds-button button-role="secondary" @gcdsClick="closeRemoval">{{ text('Cancel', 'Annuler') }}</gcds-button></div></template>
    </dialog>
  </div>
</template>
<style scoped>
.organization-section { margin-block: 2.5rem; }
.organization-section-links { display: flex; flex-wrap: wrap; gap: var(--gcds-spacing-100) var(--gcds-spacing-300); }
.organization-section-links a { display: inline-flex; align-items: center; min-block-size: 2.75rem; padding-block: var(--gcds-spacing-100); }
.organization-section-heading { font: var(--gcds-heading-h3-desktop); }
.organization-subheading { font: var(--gcds-heading-h5-desktop); }
.permission-row h4 { font: var(--gcds-heading-h6-desktop); }
.organization-prose { max-inline-size: var(--gcds-text-character-limit); }
.member-row, .permission-row { display:flex; align-items:flex-start; justify-content:space-between; gap:1.5rem; }
.member-actions { display:grid; gap:1rem; max-width:24rem; }
.member-row h3, .permission-row h4 { margin-top:0; }
.invitation-list li { padding-block:.75rem; }
.organization-dialog { max-width:36rem; padding:2rem; border:2px solid #26374a; }
.organization-dialog::backdrop { background: rgb(0 0 0 / .45); }
@media(max-width:700px) { .member-row, .permission-row { flex-direction:column; } .member-actions { width:100%; max-width:none; } .organization-dialog { margin:1rem; padding:1rem; } }
@media (width < 48em) {
  .organization-section-heading { font: var(--gcds-heading-h3-mobile); }
  .organization-subheading { font: var(--gcds-heading-h5-mobile); }
  .permission-row h4 { font: var(--gcds-heading-h6-mobile); }
}
</style>

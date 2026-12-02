<script setup lang="ts">
import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import { agreements } from '~/fixtures/agreements'
import type { PermissionLevel } from '~/composables/usePortalPeoplePreview'

const route = useRoute()
const { locale, portalPath } = usePortalLocale()
const { person } = usePortalDemo()
const { canManage, members, ownerId, permissionsFor, savePermissions } = usePortalPeoplePreview()
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }

const title = computed(() => t('People and profile', 'Personnes et profil'))
const organization = computed(() => t('Maple Community Collective', 'Collectif communautaire Maple'))
const section = computed(() => {
  const requested = route.query.section
  return requested === 'people' || requested === 'invitations' || requested === 'ownership' ? requested : 'profile'
})
const isPeople = computed(() => section.value === 'people')
const editingId = ref('')
const selected = computed(() => isPeople.value && canManage.value
  ? members.value.find(member => member.id === editingId.value)
  : undefined)
const agreement = computed(() => agreements.find(item => item.id === readRouteId('agreement', route.query.agreement)) ?? agreements[0])
const agreementId = computed(() => agreement.value?.id ?? '')
const peoplePath = computed(() => settingsPath({ section: 'people' }))
const sectionLabels = computed(() => ({
  profile: t('Profile', 'Profil'),
  people: t('People', 'Personnes'),
  invitations: t('Invitations', 'Invitations'),
  ownership: t('Transfer ownership', 'Transférer la propriété')
}))
const sections = computed(() => Object.entries(sectionLabels.value).map(([id, label]) => ({
  label,
  current: section.value === id,
  to: settingsPath(id === 'profile' ? {} : { section: id })
})))
const subjects = computed(() => ({
  agreement: { label: t('Agreement', 'Entente'), hint: t('Applies to this agreement.', 'S’applique à cette entente.') },
  claim: { label: t('Claims', 'Demandes de remboursement'), hint: t('Applies to all claims for this agreement.', 'S’applique à toutes les demandes de remboursement pour cette entente.') },
  forecast: { label: t('Forecasts', 'Prévisions'), hint: t('Applies to all forecasts for this agreement.', 'S’applique à toutes les prévisions pour cette entente.') }
}))
const levels = computed(() => ({
  none: t('No access', 'Aucun accès'),
  viewer: t('Viewer', 'Lecteur'),
  contributor: t('Contributor', 'Contributeur'),
  manager: t('Manager', 'Gestionnaire')
}))
const columns = computed(() => [
  { field: 'person', header: t('Person', 'Personne'), rowHeader: true },
  ...permissionSubjects.map(subject => ({ field: subject, header: subjects.value[subject].label })),
  ...(canManage.value ? [{ field: 'actions', header: t('Actions', 'Actions'), slotted: true }] : [])
])
const rows = computed(() => members.value.map(member => {
  const permissions = permissionsFor(agreementId.value, member.id)
  return {
    id: member.id,
    person: member.name,
    agreement: levels.value[permissions.agreement],
    claim: levels.value[permissions.claim],
    forecast: levels.value[permissions.forecast]
  }
}))
const draft = ref(permissionsFor(agreementId.value, person.value.id))
const savedName = ref('')
const sectionHeading = useTemplateRef('sectionHeading')
const editorHeading = useTemplateRef('editorHeading')
const sectionTitle = computed(() => sectionLabels.value[section.value])
useHead(() => ({ title: title.value }))

watch([isPeople, agreementId, () => readRouteId('person', route.query.person)], ([people, , id]) => {
  editingId.value = people && typeof id === 'string' ? id : ''
  savedName.value = ''
}, { immediate: true })
watch([selected, agreementId], ([member]) => {
  if (member) {
    draft.value = permissionsFor(agreementId.value, member.id)
    savedName.value = ''
  }
}, { immediate: true })
watch(section, async () => {
  await nextTick()
  sectionHeading.value?.focus()
}, { flush: 'post' })

function settingsPath(query: Record<string, string> = {}, id = agreementId.value) {
  return portalPath('/people-and-profile', { ...query, agreement: id })
}
async function editPermissions(id: string) {
  if (editingId.value !== id) editingId.value = id
  await nextTick()
  editorHeading.value?.focus()
}
async function closeEditor() {
  const opener = editingId.value
  editingId.value = ''
  await nextTick()
  document.getElementById(`edit-permissions-${opener}`)?.focus()
}
function changeAgreement(id: unknown) {
  if (typeof id !== 'string' || !agreements.some(item => item.id === id)) return
  savedName.value = ''
  void navigateTo(settingsPath(isPeople.value ? { section: 'people' } : {}, id))
}
function membership(id: string) {
  return id === ownerId.value ? t('Organization owner', 'Propriétaire de l’organisation') : t('Organization member', 'Membre de l’organisation')
}
function isLevel(value: unknown): value is PermissionLevel {
  return permissionLevels.some(level => level === value)
}
async function save() {
  const member = selected.value
  if (!member || !savePermissions(agreementId.value, member.id, draft.value)) return
  savedName.value = member.name
  await closeEditor()
}
</script>

<template>
  <div class="people-layout">
    <PortalAgreementWorkNav :label="title" :items="sections" />
    <div class="people-content">
      <DemoPageHeading :title="title" />
      <p class="organization-name">{{ organization }}</p>
      <h2 ref="sectionHeading" tabindex="-1">{{ sectionTitle }}</h2>

      <gcds-select v-if="isPeople" class="agreement-picker" :lang="locale" select-id="permissions-agreement"
        name="agreement" :label="t('Select an agreement', 'Sélectionnez une entente')" :value="agreementId" validate-on="other"
        @gcdsChange="changeAgreement($event.detail)">
        <option v-for="item in agreements" :key="item.id" :value="item.id">{{ item.title[locale] }} · {{ item.reference }}</option>
      </gcds-select>

      <template v-if="section === 'profile'">
        <dl class="profile-facts">
          <div><dt>{{ t('Name', 'Nom') }}</dt><dd>{{ person.name }}</dd></div>
          <div><dt>{{ t('Organization role', 'Rôle dans l’organisation') }}</dt><dd>{{ membership(person.id) }}</dd></div>
        </dl>
        <NuxtLink :to="peoplePath">{{ t('View agreement permissions', 'Consulter les permissions liées aux ententes') }}</NuxtLink>
      </template>

      <template v-else-if="section === 'people'">
        <p>{{ t('View who has access to each subject on this agreement.', 'Consultez les accès par sujet pour cette entente.') }}</p>
        <p v-if="!canManage">{{ t('The organization owner can change permissions.', 'Le propriétaire de l’organisation peut modifier les permissions.') }}</p>
        <p v-if="savedName" role="status">{{ t(`Permissions saved for ${savedName} (simulated).`, `Permissions enregistrées pour ${savedName} (simulation).`) }}</p>
        <gcds-table :lang="locale" :columns.prop="columns" :data.prop="rows">
          <template v-if="canManage">
            <div v-for="(row, index) in rows" :key="row.id" :slot="`cell-${index}-actions`">
              <gcds-button :id="`edit-permissions-${row.id}`" :lang="locale" size="small" button-role="secondary"
                :aria-expanded="editingId === row.id" @gcdsClick="editPermissions(row.id)">{{ t('Edit', 'Modifier') }}<span class="notification-sr-only"> {{ t(`permissions for ${row.person}`, `les permissions de ${row.person}`) }}</span></gcds-button>
            </div>
          </template>
        </gcds-table>
        <section v-if="selected" class="permission-editor" aria-labelledby="permission-editor-heading">
          <h3 id="permission-editor-heading" ref="editorHeading" tabindex="-1">{{ t('Edit permissions', 'Modifier les permissions') }}</h3>
          <p><strong>{{ selected.name }}</strong> · {{ membership(selected.id) }}</p>
          <p v-if="agreement"><strong>{{ t('Agreement', 'Entente') }}</strong> · {{ agreement.title[locale] }} · {{ agreement.reference }}</p>
          <p>{{ t('Choose one permission level for each subject on this agreement.', 'Choisissez un niveau de permission par sujet pour cette entente.') }}</p>
          <gcds-details :lang="locale" :details-title="t('What each permission level allows', 'Droits associés à chaque niveau')">
            <dl class="role-guide">
              <dt>{{ levels.none }}</dt><dd>{{ t('No access to this subject.', 'Aucun accès à ce sujet.') }}</dd>
              <dt>{{ levels.viewer }}</dt><dd>{{ t('View records and submitted history.', 'Consulter les dossiers et l’historique des soumissions.') }}</dd>
              <dt>{{ levels.contributor }}</dt><dd>{{ t('View records, prepare drafts and draft replies.', 'Consulter les dossiers et préparer des brouillons et des réponses.') }}</dd>
              <dt>{{ levels.manager }}</dt><dd>{{ t('Do everything a Contributor can do, plus submit records, send replies and withdraw eligible submissions.', 'Exercer les droits d’un contributeur, soumettre des dossiers, envoyer des réponses et retirer les soumissions admissibles.') }}</dd>
            </dl>
          </gcds-details>
          <form class="permission-form" novalidate @submit.prevent="save">
            <gcds-select v-for="subject in permissionSubjects" :key="subject" :lang="locale"
              :select-id="`permission-${subject}`" :name="subject" :label="subjects[subject].label" :hint="subjects[subject].hint"
              :value="draft[subject]" validate-on="other"
              @gcdsChange="isLevel($event.detail) && (draft[subject] = $event.detail)">
              <option v-for="level in permissionLevels" :key="level" :value="level">{{ levels[level] }}</option>
            </gcds-select>
            <div class="people-actions">
              <gcds-button :lang="locale" type="submit">{{ t('Save permissions', 'Enregistrer les permissions') }}</gcds-button>
              <gcds-button :lang="locale" button-role="secondary" @gcdsClick="closeEditor">{{ t('Cancel', 'Annuler') }}</gcds-button>
            </div>
            <p>{{ t('Permission changes are simulated for this session.', 'Les changements de permissions sont simulés pour cette session.') }}</p>
          </form>
        </section>
      </template>
      <PortalOrganizationPeople v-else :key="section" :section="section" />
    </div>
  </div>
</template>

<style scoped>
.people-layout { display: grid; grid-template-columns: minmax(10rem, 1fr) minmax(0, 3fr); gap: var(--gcds-spacing-400); }
.people-content h2 { font: var(--gcds-font-h3); margin-block: var(--gcds-spacing-500) var(--gcds-spacing-200); }
.people-content h3 { font: var(--gcds-font-h5); margin-block: var(--gcds-spacing-400) var(--gcds-spacing-200); }
.people-content p { max-width: 65ch; }
.organization-name { margin-block-start: var(--gcds-spacing-200); }
.profile-facts { display: grid; gap: var(--gcds-spacing-200); }
.profile-facts div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: var(--gcds-spacing-200); max-width: 38rem; }
.profile-facts dt, .role-guide dt { font-weight: 700; }
.profile-facts dd, .role-guide dd { margin: 0; }
.role-guide dd { margin-block-end: var(--gcds-spacing-200); }
.agreement-picker { display: block; max-width: 36rem; margin-block-end: var(--gcds-spacing-300); }
.permission-editor { border-inline-start: 3px solid #507293; padding-inline-start: 1rem; margin-block: 1.5rem; }
.permission-form { display: grid; gap: var(--gcds-spacing-200); max-width: 36rem; margin-block-start: var(--gcds-spacing-300); }
.people-actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--gcds-spacing-300); }
@media (max-width: 48rem) {
  .people-layout { display: flex; flex-direction: column; }
}
</style>

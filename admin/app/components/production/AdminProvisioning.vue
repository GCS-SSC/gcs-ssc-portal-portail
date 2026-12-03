<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { adminAccess, agencyEntry, agencyRole, integrationOperation, issuedKey, productionId, staffAccount } from '~/domain/production'
import type { StaffAccess } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const { locale, t } = useLocale()
const { profile, refreshProfile } = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const { busy, failure, run } = useAdminAction()
const access = shallowRef<StaffAccess>()
const status = ref<'agencySaved' | 'accountSaved' | 'roleSaved' | 'keyRevoked'>()
const section = ref<'agency' | 'account' | 'role' | 'key'>()
const agencyDraft = reactive({ id: '', en: '', fr: '', source: 'manual' })
const accountDraft = reactive({ name: '', email: '', password: '' })
const roleDraft = reactive({ userId: '', agencyId: '', role: '' })
const keyDraft = reactive({ agencyId: '', connectionId: '', operations: integrationOperation.options.slice() })
const secret = ref('')
const keyDialog = useTemplateRef<HTMLDialogElement>('keyDialog')
const revokeDialog = useTemplateRef<HTMLDialogElement>('revokeDialog')
const target = shallowRef<StaffAccess['keys'][number]>()
const agencies = computed(() => profile.value?.agencies ?? [])
const extensionAgencies = computed(() => agencies.value.filter(agency => agency.source === 'extension'))
const people = computed(() => access.value?.accounts.filter(account => !account.isRoot) ?? [])

async function readAccess() {
  access.value = await adminRequest('/api/access', adminAccess)
}
function retry() { void run(readAccess) }
function clearSecret() {
  keyDialog.value?.close()
  secret.value = ''
}
onMounted(() => {
  retry()
  window.addEventListener('pagehide', clearSecret)
})
onBeforeUnmount(() => window.removeEventListener('pagehide', clearSecret))

function start(next: typeof section.value) {
  section.value = next
  status.value = undefined
  failure.value = undefined
}
async function createAgency() {
  start('agency')
  const parsed = agencyEntry.pick({ id: true, name: true, source: true }).safeParse({
    id: agencyDraft.id.trim(), name: { en: agencyDraft.en, fr: agencyDraft.fr }, source: agencyDraft.source,
  })
  if (!parsed.success) { failure.value = 'invalid'; return }
  await run(async () => {
    await adminRequest('/api/access/agencies', z.unknown(), { method: 'POST', body: parsed.data })
    Object.assign(agencyDraft, { id: '', en: '', fr: '' })
    status.value = 'agencySaved'
    await refreshProfile()
  })
}
async function createAccount() {
  start('account')
  const parsed = z.object({ name: z.string().trim().min(1).max(120), email: z.email().max(254), password: z.string().min(12).max(128) })
    .safeParse({ ...accountDraft, email: accountDraft.email.trim() })
  if (!parsed.success) { failure.value = 'invalid'; return }
  await run(async () => {
    const created = await adminRequest('/api/access/accounts', staffAccount, { method: 'POST', body: parsed.data })
    Object.assign(accountDraft, { name: '', email: '', password: '' })
    roleDraft.userId = created.id
    status.value = 'accountSaved'
    await readAccess()
  })
}
function updateRole() {
  const grant = access.value?.grants.find(item => item.userId === roleDraft.userId && item.agencyId === roleDraft.agencyId)
  roleDraft.role = grant?.role ?? ''
}
async function saveRole() {
  start('role')
  const parsed = agencyRole.nullable().safeParse(roleDraft.role === 'remove' ? null : roleDraft.role)
  if (!parsed.success || !roleDraft.userId || !roleDraft.agencyId) { failure.value = 'invalid'; return }
  await run(async () => {
    await adminRequest('/api/access/grants', z.unknown(), {
      method: 'PUT', body: { userId: roleDraft.userId, agencyId: roleDraft.agencyId, role: parsed.data },
    })
    status.value = 'roleSaved'
    await readAccess()
    updateRole()
  })
}
function updateOperations(event: Event) {
  if (!(event instanceof CustomEvent)) return
  const result = z.array(integrationOperation).safeParse(event.detail)
  if (result.success) keyDraft.operations = result.data
}
async function issueKey() {
  start('key')
  const id = productionId.safeParse(keyDraft.connectionId.trim())
  if (!id.success || !keyDraft.agencyId || !keyDraft.operations.length) { failure.value = 'invalid'; return }
  await run(async () => {
    const key = await adminRequest('/api/access/keys', issuedKey, {
      method: 'POST', body: { agencyId: keyDraft.agencyId, connectionId: id.data, operations: keyDraft.operations },
    })
    secret.value = key.token
    keyDraft.connectionId = ''
    await nextTick()
    keyDialog.value?.showModal()
    await readAccess()
  })
}
async function revokeKey() {
  const key = target.value
  revokeDialog.value?.close()
  if (!key) return
  start('key')
  await run(async () => {
    await adminRequest(`/api/access/keys/${key.id}`, z.object({ revoked: z.literal(true) }), { method: 'DELETE', body: {} })
    status.value = 'keyRevoked'
    await readAccess()
  })
}
</script>

<template>
  <DemoPageHeading :title="t('access')" />
  <p v-if="busy && !access" role="status">{{ copy.loading }}</p>
  <template v-else-if="!access">
    <AdminRequestError :code="failure" />
    <gcds-button :lang="locale" @gcdsClick="retry">{{ copy.retry }}</gcds-button>
  </template>
  <template v-else>
    <nav class="access-sections" :aria-label="t('access')">
      <a href="#access-agencies">{{ copy.agency }}</a>
      <a href="#access-accounts">{{ copy.accounts }}</a>
      <a href="#access-roles">{{ copy.roles }}</a>
      <a href="#access-keys">{{ copy.keys }}</a>
    </nav>
    <section class="access-section" aria-labelledby="access-agencies">
    <h2 id="access-agencies" tabindex="-1">{{ copy.agency }}</h2>
    <ul v-if="agencies.length" class="access-records">
      <li v-for="agency in agencies" :key="agency.id">{{ agency.name[locale] }} · {{ copy[agency.source] }} · {{ displayRecordId('agency', agency.id) }}</li>
    </ul>
    <p v-else>{{ copy.noAgencies }}</p>
    <form class="production-form" novalidate @submit.prevent.stop="createAgency">
      <AdminRequestError v-if="section === 'agency'" :code="failure" />
      <p v-if="status === 'agencySaved'" role="status">{{ copy.agencySaved }}</p>
      <gcds-input input-id="access-agency-id" name="agencyId" :label="copy.agencyId" :lang="locale" required validate-on="other"
        :value="agencyDraft.id" @gcdsInput="agencyDraft.id = adminInput($event)" />
      <gcds-input input-id="access-agency-en" name="agencyEn" :label="copy.agencyNameEn" :lang="locale" required validate-on="other"
        :value="agencyDraft.en" @gcdsInput="agencyDraft.en = adminInput($event)" />
      <gcds-input input-id="access-agency-fr" name="agencyFr" :label="copy.agencyNameFr" :lang="locale" required validate-on="other"
        :value="agencyDraft.fr" @gcdsInput="agencyDraft.fr = adminInput($event)" />
      <gcds-select select-id="access-agency-source" name="agencySource" :label="copy.source" :lang="locale" :value="agencyDraft.source"
        required validate-on="other" @gcdsChange="agencyDraft.source = adminInput($event)">
        <option value="manual">{{ copy.manual }}</option>
        <option value="extension">{{ copy.extension }}</option>
      </gcds-select>
      <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.createAgency }}</gcds-button></div>
    </form>

    </section>
    <section class="access-section" aria-labelledby="access-accounts">
    <h2 id="access-accounts" tabindex="-1">{{ copy.accounts }}</h2>
    <ul class="access-records"><li v-for="account in access.accounts" :key="account.id">{{ account.name }} · {{ account.email }}<span v-if="account.isRoot"> · {{ copy.root }}</span></li></ul>
    <form class="production-form" novalidate @submit.prevent.stop="createAccount">
      <AdminRequestError v-if="section === 'account'" :code="failure" />
      <p v-if="status === 'accountSaved'" role="status">{{ copy.accountSaved }}</p>
      <gcds-input input-id="access-name" name="name" :label="copy.fullName" :lang="locale" required validate-on="other"
        :value="accountDraft.name" @gcdsInput="accountDraft.name = adminInput($event)" />
      <gcds-input input-id="access-email" name="email" :label="copy.email" :lang="locale" type="email" required validate-on="other"
        :value="accountDraft.email" @gcdsInput="accountDraft.email = adminInput($event)" />
      <gcds-input input-id="access-password" name="password" :label="copy.password" :hint="copy.passwordHint" :lang="locale"
        type="password" autocomplete="new-password" required validate-on="other" :value="accountDraft.password"
        @gcdsInput="accountDraft.password = adminInput($event)" />
      <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.createAccount }}</gcds-button></div>
    </form>

    </section>
    <section class="access-section" aria-labelledby="access-roles">
    <h2 id="access-roles" tabindex="-1">{{ copy.roles }}</h2>
    <p v-if="!people.length || !agencies.length">{{ copy.rolePrerequisites }}</p>
    <form v-else class="production-form" novalidate @submit.prevent.stop="saveRole">
      <AdminRequestError v-if="section === 'role'" :code="failure" />
      <p v-if="status === 'roleSaved'" role="status">{{ copy.roleSaved }}</p>
      <gcds-select select-id="access-role-user" name="user" :label="copy.staffAccount" :lang="locale" :value="roleDraft.userId"
        required validate-on="other" @gcdsChange="roleDraft.userId = adminInput($event); updateRole()">
        <option value="">{{ copy.choose }}</option>
        <option v-for="account in people" :key="account.id" :value="account.id">{{ account.name }} · {{ account.email }}</option>
      </gcds-select>
      <gcds-select select-id="access-role-agency" name="agency" :label="copy.agency" :lang="locale" :value="roleDraft.agencyId"
        required validate-on="other" @gcdsChange="roleDraft.agencyId = adminInput($event); updateRole()">
        <option value="">{{ copy.choose }}</option>
        <option v-for="agency in agencies" :key="agency.id" :value="agency.id">{{ agency.name[locale] }}</option>
      </gcds-select>
      <gcds-select select-id="access-role" name="role" :label="copy.role" :lang="locale" :value="roleDraft.role"
        required validate-on="other" @gcdsChange="roleDraft.role = adminInput($event)">
        <option value="">{{ copy.choose }}</option>
        <option v-for="role in agencyRole.options" :key="role" :value="role">{{ copy[role] }}</option>
        <option value="remove">{{ copy.removeRole }}</option>
      </gcds-select>
      <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.saveRole }}</gcds-button></div>
    </form>

    </section>
    <section class="access-section" aria-labelledby="access-keys">
    <h2 id="access-keys" tabindex="-1">{{ copy.keys }}</h2>
    <p v-if="!access.keys.length">{{ copy.noKeys }}</p>
    <ul v-else class="access-records">
      <li v-for="key in access.keys" :key="key.id">
        <strong>{{ displayRecordId('source', key.connectionId) }}</strong> · {{ displayRecordId('agency', key.agencyId) }} · {{ copy[key.revokedAt ? 'inactive' : 'active'] }}
        <p>{{ displayRecordId('key', key.id) }}<br>{{ key.operations.map(operation => copy[operation]).join(' · ') }}</p>
        <gcds-button v-if="!key.revokedAt" :lang="locale" button-role="danger" :disabled="busy"
          @gcdsClick="target = key; revokeDialog?.showModal()">{{ copy.revokeKey }} · {{ displayRecordId('key', key.id) }}</gcds-button>
      </li>
    </ul>
    <p v-if="!extensionAgencies.length">{{ copy.noExtensionAgency }}</p>
    <form v-else class="production-form" novalidate @submit.prevent.stop="issueKey">
      <AdminRequestError v-if="section === 'key'" :code="failure" />
      <p v-if="status === 'keyRevoked'" role="status">{{ copy.keyRevoked }}</p>
      <gcds-select select-id="access-key-agency" name="keyAgency" :label="copy.agency" :lang="locale" :value="keyDraft.agencyId"
        required validate-on="other" @gcdsChange="keyDraft.agencyId = adminInput($event)">
        <option value="">{{ copy.choose }}</option>
        <option v-for="agency in extensionAgencies" :key="agency.id" :value="agency.id">{{ agency.name[locale] }}</option>
      </gcds-select>
      <gcds-input input-id="access-connection" name="connection" :label="copy.connectionId" :lang="locale"
        required validate-on="other" :value="keyDraft.connectionId" @gcdsInput="keyDraft.connectionId = adminInput($event)" />
      <gcds-checkboxes name="key-operations" :legend="copy.operations" :lang="locale" required validate-on="other"
        :options="integrationOperation.options.map(operation => ({ label: copy[operation], value: operation, checked: keyDraft.operations.includes(operation) }))"
        @gcdsChange="updateOperations" />
      <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.issueKey }}</gcds-button></div>
    </form>
    </section>
  </template>
  <dialog ref="keyDialog" aria-labelledby="issued-key-title" @close="secret = ''">
    <h2 id="issued-key-title">{{ copy.issuedKey }}</h2>
    <p>{{ copy.oneTime }}</p>
    <gcds-input v-if="secret" input-id="issued-key" name="issued-key" :label="copy.keyValue" :value="secret"
      :lang="locale" autocomplete="off" readonly />
    <div class="dialog-actions"><gcds-button autofocus :lang="locale" @gcdsClick="keyDialog?.close()">{{ copy.hideKey }}</gcds-button></div>
  </dialog>
  <dialog ref="revokeDialog" aria-labelledby="revoke-key-title">
    <h2 id="revoke-key-title">{{ copy.confirmRevoke }}</h2>
    <p>{{ copy.revokeHint }}</p>
    <p>{{ displayRecordId('source', target?.connectionId) }} · {{ displayRecordId('key', target?.id) }}</p>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="revokeDialog?.close()">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="revokeKey">{{ copy.revokeKey }}</gcds-button>
    </div>
  </dialog>
</template>


<style scoped>
.access-sections {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--gcds-spacing-300);
  padding-block-end: var(--gcds-spacing-200);
  border-block-end: 1px solid var(--gcds-border-default);
}
.access-sections a { display: inline-flex; align-items: center; min-block-size: 44px; }
.access-section + .access-section {
  border-block-start: 1px solid var(--gcds-border-default);
  margin-block-start: var(--gcds-spacing-500);
}
.access-section h2 { scroll-margin-block-start: var(--gcds-spacing-200); }
.access-records { list-style: none; padding: 0; }
.access-records > li { border-block-start: 1px solid var(--gcds-border-default); padding-block: var(--gcds-spacing-150); }
</style>

<script setup lang="ts">
import { displayRecordId, readRouteId } from '@gcs-ssc-portal-portail/record-ids'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { adminAccess, agencyEntry, agencyRole, integrationOperation, issuedKey, productionId, staffAccount } from '~/domain/production'
import type { StaffAccess } from '~/domain/production'
import { productionCopy } from '~/locales/production'

const { locale, localePath, t } = useLocale()
const { profile, refreshProfile } = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const route = useRoute()
const router = useRouter()
const accessViews = z.enum(['agencies', 'accounts', 'roles', 'keys', 'new-agency'])
const view = computed(() => accessViews.safeParse(route.query.view).data ?? 'agencies')
const heading = useTemplateRef<HTMLHeadingElement>('heading')
const viewLinks = computed(() => [
  { label: copy.value.agencies, current: view.value === 'agencies' || view.value === 'new-agency', to: localePath('/access') },
  { label: copy.value.accounts, current: view.value === 'accounts', to: localePath('/access?view=accounts') },
  { label: copy.value.roles, current: view.value === 'roles', to: localePath('/access?view=roles') },
  { label: copy.value.keys, current: view.value === 'keys', to: localePath('/access?view=keys') },
])

const { busy, failure, run } = useAdminAction()
const access = shallowRef<StaffAccess>()
const status = ref<'agencySaved' | 'accountSaved' | 'roleSaved' | 'keyRevoked'>()
const section = ref<'agency' | 'account' | 'role' | 'key'>()
const agencyDraft = reactive({ acronym: '', en: '', fr: '', source: 'manual' })
const accountDraft = reactive({ name: '', email: '', password: '' })
const roleDraft = reactive({ userId: '', agencyId: '', role: '' })
const keyDraft = reactive({ agencyId: '', connectionId: '', operations: integrationOperation.options.slice() })
const secret = ref('')
const keyDialog = useTemplateRef<HTMLDialogElement>('keyDialog')
const revokeDialog = useTemplateRef<HTMLDialogElement>('revokeDialog')
const target = shallowRef<StaffAccess['keys'][number]>()
const agencies = computed(() => profile.value?.agencies ?? [])
const extensionAgencies = computed(() => agencies.value.filter(agency => agency.source === 'extension'))
const scopedKeys = computed(() => view.value === 'keys' && route.query.agency !== undefined)
const keyAgency = computed(() => scopedKeys.value
  ? extensionAgencies.value.find(agency => agency.id === readRouteId('agency', route.query.agency))
  : undefined)
const keys = computed(() => (access.value?.keys ?? []).filter(key => !scopedKeys.value || key.agencyId === keyAgency.value?.id))
const headingText = computed(() => {
  if (view.value === 'new-agency') return copy.value.createAgency
  if (keyAgency.value) return keyAgency.value.name[locale.value]
  return viewLinks.value.find(item => item.current)?.label ?? copy.value.agencies
})
watch([scopedKeys, keyAgency], () => {
  Object.assign(keyDraft, { agencyId: keyAgency.value?.id ?? '', connectionId: '', operations: integrationOperation.options.slice() })
}, { immediate: true })

const people = computed(() => access.value?.accounts.filter(account => !account.isRoot) ?? [])

async function readAccess() {
  access.value = await adminRequest('/v1/access', adminAccess)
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

watch([view, () => route.query.agency], ([next], [previous]) => {
  if (previous === 'new-agency' && next !== previous) Object.assign(agencyDraft, { acronym: '', en: '', fr: '', source: 'manual' })
  if (next === 'new-agency') start('agency')
  heading.value?.focus()
}, { flush: 'post' })

function start(next: typeof section.value) {
  section.value = next
  status.value = undefined
  failure.value = undefined
}
async function createAgency() {
  start('agency')
  const parsed = agencyEntry.pick({ acronym: true, name: true, source: true }).safeParse({
    acronym: agencyDraft.acronym, name: { en: agencyDraft.en, fr: agencyDraft.fr }, source: agencyDraft.source,
  })
  if (!parsed.success) { failure.value = 'invalid'; return }
  await run(async () => {
    await adminRequest('/v1/access/agencies', z.unknown(), { method: 'POST', body: parsed.data })
    Object.assign(agencyDraft, { acronym: '', en: '', fr: '' })
    status.value = 'agencySaved'
    if (view.value === 'new-agency') await router.push(localePath('/access'))
    await refreshProfile()
  })
}
async function createAccount() {
  start('account')
  const parsed = z.object({ name: z.string().trim().min(1).max(120), email: z.email().max(254), password: z.string().min(12).max(128) })
    .safeParse({ ...accountDraft, email: accountDraft.email.trim() })
  if (!parsed.success) { failure.value = 'invalid'; return }
  await run(async () => {
    const created = await adminRequest('/v1/access/accounts', staffAccount, { method: 'POST', body: parsed.data })
    Object.assign(accountDraft, { name: '', email: '', password: '' })
    roleDraft.userId = created.id
    updateRole()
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
    await adminRequest('/v1/access/grants', z.unknown(), {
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
    const key = await adminRequest('/v1/access/keys', issuedKey, {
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
    await adminRequest(`/v1/access/keys/${key.id}`, z.object({ revoked: z.literal(true) }), { method: 'DELETE', body: {} })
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
    <div class="access-workspace">
      <WorkspaceSectionNav :label="t('access')" :items="viewLinks" />
      <section class="access-content" aria-labelledby="access-heading">
        <div class="access-heading">
          <h2 id="access-heading" ref="heading" tabindex="-1">{{ headingText }}</h2>
          <NuxtLink v-if="view === 'agencies'" :to="localePath('/access?view=new-agency')">{{ copy.createAgency }}</NuxtLink>
        </div>
        <template v-if="view === 'agencies'">
          <p v-if="status === 'agencySaved'" role="status">{{ copy.agencySaved }}</p>
          <AdminRequestError v-if="status === 'agencySaved'" :code="failure" />
          <gcds-button v-if="status === 'agencySaved' && failure" button-role="secondary" :lang="locale"
            :disabled="busy" @gcdsClick="run(refreshProfile)">{{ copy.retry }}</gcds-button>
          <ul v-if="agencies.length" class="access-records">
            <li v-for="agency in agencies" :key="agency.id">
              <strong :lang="locale">{{ agency.name[locale] }}</strong>
              <p>{{ copy[agency.source] }} · {{ displayRecordId('agency', agency.id) }}</p>
              <NuxtLink v-if="agency.source === 'extension'" :to="localePath('/access?view=keys&agency=' + agency.id)">
                {{ copy.keys }} · {{ agency.name[locale] }}
              </NuxtLink>
            </li>
          </ul>
          <p v-else>{{ copy.noAgencies }}</p>
        </template>
        <form v-else-if="view === 'new-agency'" class="production-form" novalidate @submit.prevent.stop="createAgency">
          <AdminRequestError v-if="section === 'agency'" :code="failure" />
          <gcds-input input-id="access-agency-acronym" name="agencyAcronym" :label="copy.agencyAcronym" :lang="locale" required
            maxlength="24" validate-on="other" :value="agencyDraft.acronym" @gcdsInput="agencyDraft.acronym = adminInput($event)" />
          <gcds-input input-id="access-agency-en" name="agencyEn" :label="copy.agencyNameEn" :lang="locale" required validate-on="other"
            :value="agencyDraft.en" @gcdsInput="agencyDraft.en = adminInput($event)" />
          <gcds-input input-id="access-agency-fr" name="agencyFr" :label="copy.agencyNameFr" :lang="locale" required validate-on="other"
            :value="agencyDraft.fr" @gcdsInput="agencyDraft.fr = adminInput($event)" />
          <gcds-select select-id="access-agency-source" name="agencySource" :label="copy.source" :lang="locale" :value="agencyDraft.source"
            required validate-on="other" @gcdsChange="agencyDraft.source = adminInput($event)">
            <option value="manual">{{ copy.manual }}</option>
            <option value="extension">{{ copy.extension }}</option>
          </gcds-select>
          <div class="access-heading">
            <gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.createAgency }}</gcds-button>
            <NuxtLink :to="localePath('/access')">{{ t('cancel') }}</NuxtLink>
          </div>
        </form>
        <template v-else-if="view === 'accounts'">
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
        </template>
        <template v-else-if="view === 'roles'">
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
        </template>
        <template v-else-if="view === 'keys'">
          <template v-if="scopedKeys && !keyAgency">
            <AdminRequestError code="missing" />
            <NuxtLink :to="localePath('/access')">{{ copy.agencies }}</NuxtLink>
          </template>
          <template v-else>
            <h3 v-if="keyAgency">{{ copy.keys }}</h3>
            <p v-if="!keys.length">{{ copy.noKeys }}</p>
            <ul v-else class="access-records">
              <li v-for="key in keys" :key="key.id">
                <strong>{{ displayRecordId('source', key.connectionId) }}</strong> ·
                {{ agencies.find(agency => agency.id === key.agencyId)?.name[locale] ?? displayRecordId('agency', key.agencyId) }} · {{ copy[key.revokedAt ? 'inactive' : 'active'] }}
                <p>{{ displayRecordId('key', key.id) }}<br>{{ key.operations.map(operation => copy[operation]).join(' · ') }}</p>
                <gcds-button v-if="!key.revokedAt" :lang="locale" button-role="danger" :disabled="busy"
                  @gcdsClick="target = key; revokeDialog?.showModal()">{{ copy.revokeKey }} · {{ displayRecordId('key', key.id) }}</gcds-button>
              </li>
            </ul>
            <p v-if="!extensionAgencies.length">{{ copy.noExtensionAgency }}</p>
            <form v-else class="production-form" novalidate @submit.prevent.stop="issueKey">
              <AdminRequestError v-if="section === 'key'" :code="failure" />
              <p v-if="status === 'keyRevoked'" role="status">{{ copy.keyRevoked }}</p>
              <gcds-select v-if="!keyAgency" select-id="access-key-agency" name="keyAgency" :label="copy.agency" :lang="locale" :value="keyDraft.agencyId"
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
          </template>
        </template>
      </section>
    </div>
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
.access-workspace { display: grid; gap: var(--gcds-spacing-400); }
.access-content { min-inline-size: 0; }
.access-heading { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: var(--gcds-spacing-200); }
.access-heading h2 { margin-block: 0; }
.access-heading a, .access-records a { display: inline-flex; align-items: center; min-block-size: 44px; }
.access-records { list-style: none; padding: 0; }
.access-records > li { border-block-start: 1px solid var(--gcds-border-default); padding-block: var(--gcds-spacing-150); overflow-wrap: anywhere; }
@media (min-width: 48rem) {
  .access-workspace { grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); }
}
</style>

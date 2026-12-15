<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import AdminAgencyForm from './AdminAgencyForm.vue'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { adminAccess, agencyRole, integrationOperation, issuedKey, productionId, staffAccount } from '~/domain/production'
import type { AgencyEntry, StaffAccess } from '~/domain/production'
import { productionCopy } from '~/locales/production'
import { agencyGrants, delegationPath, grantCommand } from '~/domain/agencyAccess'

const { locale, localePath, t } = useLocale()
const { profile, refreshProfile } = useAdminProduction()
const copy = computed(() => productionCopy[locale.value])
const props = defineProps<{ agencyId?: string }>()
const route = useRoute()
const invalidScope = computed(() => route.query.agency !== undefined && !props.agencyId)
function delegationLink(destination: 'accounts' | 'roles') {
  return invalidScope.value ? undefined : localePath(delegationPath(destination, props.agencyId))
}
const router = useRouter()
const accessViews = z.enum(['agencies', 'accounts', 'roles', 'keys', 'new-agency', 'edit-agency'])
const task = computed(() => accessViews.safeParse(route.query.view).data ?? 'agencies')
const view = computed(() => task.value === 'edit-agency' ? 'agencies' : task.value)
const heading = useTemplateRef<HTMLHeadingElement>('heading')
watch(heading, element => { if (task.value === 'edit-agency') element?.focus() })
const agencyForm = useTemplateRef<InstanceType<typeof AdminAgencyForm>>('agencyForm')
const viewLinks = computed(() => [
  { label: copy.value.agencies, current: view.value === 'agencies' || view.value === 'new-agency', to: localePath('/access') },
  { label: copy.value.accounts, current: view.value === 'accounts', to: delegationLink('accounts') },
  { label: copy.value.roles, current: view.value === 'roles', to: delegationLink('roles') },
  { label: copy.value.keys, current: view.value === 'keys', to: localePath('/access?view=keys') },
])

const { busy, failure, run } = useAdminAction()
const access = shallowRef<StaffAccess>()
const status = ref<'agencySaved' | 'agencyUpdated' | 'accountSaved' | 'roleSaved' | 'keyRevoked'>()
const section = ref<'agency' | 'account' | 'role' | 'key'>()
const agencySaved = computed(() => status.value === 'agencySaved' || status.value === 'agencyUpdated')
const selectedAgency = useFundingAgency()
const accountDraft = reactive({ name: '', email: '', password: '' })
const roleDraft = reactive({ userId: '', agencyId: props.agencyId ?? '', role: '' })
const roleForm = useTemplateRef<HTMLFormElement>('roleForm')
const keyDraft = reactive({ agencyId: '', connectionId: '', operations: integrationOperation.options.slice() })
const secret = ref('')
const keyDialog = useTemplateRef<HTMLDialogElement>('keyDialog')
const revokeDialog = useTemplateRef<HTMLDialogElement>('revokeDialog')
const target = shallowRef<StaffAccess['keys'][number]>()
const agencies = computed(() => profile.value?.agencies ?? [])
watch(agencies, async () => {
  const focused = document.activeElement
  if (!(focused instanceof HTMLAnchorElement) || !focused.closest('.access-records')) return
  await nextTick()
  if (focused.isConnected && document.activeElement === document.body) focused.focus()
})
const scopedKeys = computed(() => view.value === 'keys' && route.query.agency !== undefined)
const keyAgency = computed(() => scopedKeys.value ? selectedAgency.value : undefined)
const keys = computed(() => (access.value?.keys ?? []).filter(key => !scopedKeys.value || key.agencyId === keyAgency.value?.id))
const headingText = computed(() => {
  if (view.value === 'new-agency') return copy.value.createAgency
  if (task.value === 'edit-agency') return copy.value.editAgency
  if (keyAgency.value) return keyAgency.value.name[locale.value]
  return viewLinks.value.find(item => item.current)?.label ?? copy.value.agencies
})
watch([scopedKeys, keyAgency], () => {
  Object.assign(keyDraft, { agencyId: keyAgency.value?.id ?? '', connectionId: '', operations: integrationOperation.options.slice() })
}, { immediate: true })

const people = computed(() => access.value?.accounts.filter(account => !account.isRoot)
  .map(account => ({ id: account.id, label: account.name + ' · ' + account.email })) ?? [])
const selectedPerson = computed(() => people.value.find(person => person.id === roleDraft.userId))

const roleAgencies = computed(() => route.query.agency === undefined ? agencies.value : agencies.value.filter(agency => agency.id === props.agencyId))
const roleAgency = computed(() => roleAgencies.value.find(item => item.id === roleDraft.agencyId))
const grants = computed(() => access.value && roleAgency.value ? agencyGrants(access.value, roleAgency.value.id) : [])
const currentRole = computed(() => grants.value.find(item => item.id === roleDraft.userId)?.role ?? '')
const roleDirty = computed(() => view.value === 'roles' && roleDraft.role !== currentRole.value)
const savingRole = computed(() => view.value === 'roles' && busy.value && section.value === 'role')
const { guard, resolveDiscard } = useApplicationDiscard(roleDirty, savingRole)

watch([view, () => props.agencyId], ([next, agencyId], [previous, previousId]) => {
  if (agencyId !== previousId) Object.assign(roleDraft, { agencyId: agencyId ?? '', userId: '', role: '' })
  if (next === 'roles' || previous === 'roles') resetRole()
})

watch(heading, element => {
  if (view.value === 'accounts' || view.value === 'roles') element?.focus()
})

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

watch([task, () => selectedAgency.value?.id], ([next], [previous, previousId]) => {
  if (next === 'new-agency' || next === 'edit-agency') start('agency')
  const edit = previous === 'edit-agency' && next === 'agencies' && previousId
    ? document.getElementById('edit-' + displayRecordId('agency', previousId)) : undefined
  if (edit) edit.focus()
  else heading.value?.focus()
}, { flush: 'post' })

function start(next: typeof section.value) {
  section.value = next
  status.value = undefined
  failure.value = undefined
}
async function agencyCommitted(saved: AgencyEntry) {
  const editing = task.value === 'edit-agency'
  status.value = editing ? 'agencyUpdated' : 'agencySaved'
  if (editing && profile.value) {
    profile.value.agencies = agencies.value.map(agency => agency.id === saved.id ? saved : agency)
  }
  await router.push(localePath('/access'))
  await run(refreshProfile)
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
    roleDraft.role = currentRole.value
    status.value = 'accountSaved'
    await readAccess()
  })
}
function resetRole() {
  start('role')
  roleDraft.role = currentRole.value
}
function discardRole() {
  resetRole()
  resolveDiscard(true)
}
async function choosePair(field: 'userId' | 'agencyId', event: Event) {
  const control = event.currentTarget
  const next = adminInput(event)
  if (roleDraft[field] === next) return
  if (!await guard()) {
    if (control && 'value' in control) control.value = roleDraft[field]
    return
  }
  roleDraft[field] = next
  resetRole()
}
async function saveRole() {
  if (busy.value || !access.value) return
  start('role')
  const body = grantCommand({ access: access.value, agencyIds: roleAgencies.value.map(item => item.id) }, roleDraft)
  if (!body) {
    failure.value = 'invalid'
    const field = !roleDraft.userId ? 'user' : !roleDraft.agencyId ? 'agency' : 'role'
    await nextTick()
    roleForm.value?.querySelector('[name="' + field + '"]')?.shadowRoot?.querySelector('select')?.focus()
    return
  }
  await run(async () => {
    await adminRequest('/v1/access/grants', z.unknown(), { method: 'PUT', body })
    status.value = 'roleSaved'
    await readAccess()
    roleDraft.role = currentRole.value
  })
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
  <div v-else-if="invalidScope && (view === 'agencies' || view === 'accounts' || view === 'roles')" class="access-content">
    <AdminRequestError code="missing" />
    <NuxtLink :to="localePath('/access')">{{ copy.agencies }}</NuxtLink>
  </div>
  <template v-else>
    <div class="access-workspace">
      <WorkspaceSectionNav :label="t('access')" :items="viewLinks" />
      <section class="access-content" aria-labelledby="access-heading">
        <div class="access-heading">
          <h2 id="access-heading" ref="heading" tabindex="-1" @keydown.esc="agencyForm?.cancel()">{{ headingText }}</h2>
          <NuxtLink v-if="task === 'agencies'" :to="localePath('/access?view=new-agency')">{{ copy.createAgency }}</NuxtLink>
        </div>
        <template v-if="task === 'agencies'">
          <p v-if="agencySaved" role="status">{{ status === 'agencyUpdated' ? copy.agencyUpdated : copy.agencySaved }}</p>
          <AdminRequestError v-if="agencySaved" :code="failure" />
          <gcds-button v-if="agencySaved && failure" button-role="secondary" :lang="locale"
            :disabled="busy" @gcdsClick="run(refreshProfile)">{{ copy.retry }}</gcds-button>
          <ul v-if="agencies.length" class="access-records">
            <li v-for="agency in agencies" :key="agency.id">
              <strong :lang="locale">{{ agency.name[locale] }}</strong>
              <p>{{ copy[agency.source] }} · {{ displayRecordId('agency', agency.id) }}</p>
              <div class="production-actions">
                <NuxtLink :id="'edit-' + displayRecordId('agency', agency.id)" :to="localePath('/access?view=edit-agency&agency=' + agency.id)">
                  {{ copy.edit }} · {{ agency.name[locale] }}
                </NuxtLink>
                <NuxtLink :to="localePath('/access?view=keys&agency=' + agency.id)">
                  {{ copy.keys }} · {{ agency.name[locale] }}
                </NuxtLink>
                <NuxtLink :to="localePath(delegationPath('roles', agency.id))">
                  {{ copy.roles }} · {{ agency.name[locale] }}
                </NuxtLink>
              </div>
            </li>
          </ul>
          <p v-else>{{ copy.noAgencies }}</p>
        </template>
        <template v-else-if="task === 'edit-agency' && !selectedAgency">
          <AdminRequestError code="missing" />
          <NuxtLink :to="localePath('/access')">{{ copy.agencies }}</NuxtLink>
        </template>
        <AdminAgencyForm ref="agencyForm" v-else-if="task === 'new-agency' || task === 'edit-agency'" :key="task + selectedAgency?.id"
          :agency="task === 'edit-agency' ? selectedAgency : undefined" @saved="agencyCommitted" />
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
          <template v-if="roleAgency">
            <h3>{{ copy.currentRoles }} · {{ roleAgency.name[locale] }}</h3>
            <ul v-if="grants.length" class="access-records" :aria-label="copy.currentRoles">
              <li v-for="grant in grants" :key="grant.id">{{ grant.name }} · {{ grant.email }} · {{ copy[grant.role] }}</li>
            </ul>
            <p v-else>{{ copy.noRoles }}</p>
          </template>
          <p v-if="!people.length || !agencies.length">{{ copy.rolePrerequisites }}</p>
          <form v-else ref="roleForm" class="production-form" novalidate @submit.prevent.stop="saveRole">
            <AdminRequestError v-if="section === 'role'" :code="failure" />
            <p v-if="status === 'roleSaved'" role="status">{{ copy.roleSaved }}</p>
            <gcds-select select-id="access-role-user" name="user" :label="copy.staffAccount" :lang="locale" :value="roleDraft.userId"
              :hint="selectedPerson?.label" :required="!busy" :disabled="busy" validate-on="other" @gcdsChange="choosePair('userId', $event)">
              <option value="">{{ copy.choose }}</option>
              <option v-for="account in people" :key="account.id" :value="account.id">{{ account.label }}</option>
            </gcds-select>
            <gcds-select select-id="access-role-agency" name="agency" :label="copy.agency" :lang="locale" :value="roleDraft.agencyId"
              :hint="roleAgency?.name[locale]" :required="!props.agencyId && !busy" :disabled="!!props.agencyId || busy"
              validate-on="other" @gcdsChange="choosePair('agencyId', $event)">
              <option value="">{{ copy.choose }}</option>
              <option v-for="agency in roleAgencies" :key="agency.id" :value="agency.id">{{ agency.name[locale] }}</option>
            </gcds-select>
            <gcds-select :key="JSON.stringify([roleDraft.userId, roleDraft.agencyId, currentRole])"
              select-id="access-role" name="role" :label="copy.role" :lang="locale" :value="roleDraft.role"
              :required="!busy" :disabled="busy" validate-on="other" @gcdsChange="start('role'); roleDraft.role = adminInput($event)">
              <option value="">{{ copy.choose }}</option>
              <option v-for="role in agencyRole.options" :key="role" :value="role">{{ copy[role] }}</option>
              <option v-if="currentRole" value="remove">{{ copy.removeRole }}</option>
            </gcds-select>
            <div class="production-actions">
              <gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.saveRole }}</gcds-button>
              <gcds-button type="button" :lang="locale" button-role="secondary" :disabled="busy" @gcdsClick="resetRole">{{ t('cancel') }}</gcds-button>
            </div>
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
            <p v-if="!agencies.length">{{ copy.noAgencies }}</p>
            <form v-else class="production-form" novalidate @submit.prevent.stop="issueKey">
              <AdminRequestError v-if="section === 'key'" :code="failure" />
              <p v-if="status === 'keyRevoked'" role="status">{{ copy.keyRevoked }}</p>
              <gcds-select v-if="!keyAgency" select-id="access-key-agency" name="keyAgency" :label="copy.agency" :lang="locale" :value="keyDraft.agencyId"
                required validate-on="other" @gcdsChange="keyDraft.agencyId = adminInput($event)">
                <option value="">{{ copy.choose }}</option>
                <option v-for="agency in agencies" :key="agency.id" :value="agency.id">{{ agency.name[locale] }}</option>
              </gcds-select>
              <gcds-input input-id="access-connection" name="connection" :label="copy.connectionId" :lang="locale"
                required validate-on="other" :value="keyDraft.connectionId" @gcdsInput="keyDraft.connectionId = adminInput($event)" />
              <p>{{ copy['connection:read'] }}</p>
              <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.issueKey }}</gcds-button></div>
            </form>
          </template>
        </template>
      </section>
    </div>
  </template>
  <dialog ref="discardDialog" aria-labelledby="grant-discard-title" @cancel.prevent="resolveDiscard(false)">
    <h2 id="grant-discard-title">{{ t('discardTitle') }}</h2>
    <p>{{ t('discardDescription') }}</p>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="discardRole">{{ t('discardConfirm') }}</gcds-button>
    </div>
  </dialog>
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
.access-content { min-inline-size: 0; overflow-wrap: anywhere; }
.access-heading { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: var(--gcds-spacing-200); }
.access-heading h2 { margin-block: 0; }
.access-heading a, .access-records a { display: inline-flex; align-items: center; min-block-size: 44px; }
.access-records { list-style: none; padding: 0; }
.access-records > li { border-block-start: 1px solid var(--gcds-border-default); padding-block: var(--gcds-spacing-150); overflow-wrap: anywhere; }
@media (min-width: 48rem) {
  .access-workspace { grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); }
}
</style>

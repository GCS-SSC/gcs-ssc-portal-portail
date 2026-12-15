<script setup lang="ts">
import { displayRecordId } from 'portal-portail-record-ids'
import AdminAgencyForm from './AdminAgencyForm.vue'
import AdminRequestError from './AdminRequestError.vue'
import { z } from 'zod'
import { adminAccess, agencyRole, integrationOperation, issuedKey, productionId, staffAccount } from '~/domain/production'
import type { AgencyEntry, StaffAccess } from '~/domain/production'
import { productionCopy } from '~/locales/production'
import { agencyGrants, delegationPath, grantCommand, hasAccountDraft, refreshedGrant } from '~/domain/agencyAccess'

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

const { busy: writing, failure, run } = useAdminAction()
const { busy: reading, failure: readFailure, run: read } = useAdminAction()
const access = shallowRef<StaffAccess>()
type AccessSuccess = 'accountSaved' | 'roleSaved' | 'issuedKey' | 'keyRevoked'
const status = ref<AccessSuccess | 'agencySaved' | 'agencyUpdated'>()
const pending = shallowRef<{ kind: 'profile' } | {
  kind: 'access'; scope?: string; userId: string; agencyId: string
}>()
const matchingScope = computed(() => pending.value?.kind !== 'access' || props.agencyId === pending.value.scope)
const busy = computed(() => writing.value || reading.value || !!pending.value)
const recovery = useTemplateRef<HTMLElement>('recovery')
const selectedAgency = useFundingAgency()
const emptyAccount = { name: '', email: '', password: '' }
const accountDraft = reactive({ ...emptyAccount })
const roleDraft = reactive({ userId: '', agencyId: props.agencyId ?? '', role: '' })
const roleForm = useTemplateRef<HTMLFormElement>('roleForm')
const keyDraft = reactive({ agencyId: '', connectionId: '', operations: integrationOperation.options.slice() })
const secret = ref('')
const connectionConflict = ref(false)
const keyDialog = useTemplateRef<HTMLDialogElement>('keyDialog')
const issueButton = useTemplateRef<HTMLElement>('issueButton')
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
function resetKey() {
  Object.assign(keyDraft, { agencyId: keyAgency.value?.id ?? '', connectionId: '', operations: integrationOperation.options.slice() })
}
watch([scopedKeys, () => keyAgency.value?.id], resetKey, { immediate: true })

const people = computed(() => access.value?.accounts.filter(account => !account.isRoot)
  .map(account => ({ id: account.id, label: account.name + ' · ' + account.email })) ?? [])
const selectedPerson = computed(() => people.value.find(person => person.id === roleDraft.userId))

const roleAgencies = computed(() => route.query.agency === undefined ? agencies.value : agencies.value.filter(agency => agency.id === props.agencyId))
const roleAgency = computed(() => roleAgencies.value.find(item => item.id === roleDraft.agencyId))
const grants = computed(() => access.value && roleAgency.value ? agencyGrants(access.value, roleAgency.value.id) : [])
const currentRole = computed(() => grants.value.find(item => item.id === roleDraft.userId)?.role ?? '')
const dirty = computed(() => {
  if (view.value === 'accounts') return hasAccountDraft(accountDraft)
  if (view.value === 'keys') return keyDraft.connectionId !== ''
  return view.value === 'roles' && !pending.value && roleDraft.role !== currentRole.value
})
const { guard, resolveDiscard } = useApplicationDiscard(dirty, writing, { onLeave: clearSecret })

watch([task, () => props.agencyId], ([next, agencyId], [previous, previousId]) => {
  if (agencyId !== previousId) Object.assign(roleDraft, { agencyId: agencyId ?? '', userId: '', role: '' })
  if (!pending.value) clearFeedback()
  if (next === 'roles' || previous === 'roles') roleDraft.role = currentRole.value
  if (previous === 'keys') {
    revokeDialog.value?.close()
    target.value = undefined
  }
})

watch(heading, element => {
  if (view.value === 'accounts' || view.value === 'roles') element?.focus()
})

async function retry() {
  if (reading.value) return
  const recovering = !!readFailure.value && !!pending.value
  await read(async () => {
    if (pending.value?.kind === 'profile') {
      await refreshProfile()
    } else {
      access.value = await adminRequest('/v1/access', adminAccess)
      if (pending.value && matchingScope.value) {
        roleDraft.userId = pending.value.userId
        roleDraft.agencyId = pending.value.agencyId
      }
      if (!matchingScope.value) clearFeedback()
      Object.assign(roleDraft, refreshedGrant(access.value, roleDraft))
    }
    pending.value = undefined
  })
  await nextTick()
  if (document.activeElement === document.body) {
    if (readFailure.value) recovery.value?.focus()
    else if (recovering) heading.value?.focus()
    else restoreIssueFocus()
  }
}

function refreshAccess(success: AccessSuccess) {
  status.value = success
  pending.value = { kind: 'access', scope: props.agencyId, userId: roleDraft.userId, agencyId: roleDraft.agencyId }
  return retry()
}
function clearSecret() {
  keyDialog.value?.close()
  secret.value = ''
}
function clearPrivateFields() {
  Object.assign(accountDraft, emptyAccount)
  keyDraft.connectionId = ''
  clearSecret()
}
function restoreIssueFocus() {
  if (secret.value || status.value !== 'issuedKey' || task.value !== 'keys') return
  if (recovery.value) recovery.value.focus()
  else issueButton.value?.shadowRoot?.querySelector('button')?.focus()
}
onMounted(() => {
  void retry()
  window.addEventListener('pagehide', clearPrivateFields)
})
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', clearPrivateFields)
  clearPrivateFields()
})

watch([task, () => selectedAgency.value?.id], ([next], [previous, previousId]) => {
  const edit = previous === 'edit-agency' && next === 'agencies' && previousId
    ? document.getElementById('edit-' + displayRecordId('agency', previousId)) : undefined
  if (edit) edit.focus()
  else heading.value?.focus()
}, { flush: 'post' })

function clearFeedback() {
  status.value = undefined
  failure.value = undefined
  connectionConflict.value = false
}
async function agencyCommitted(saved: AgencyEntry) {
  const editing = task.value === 'edit-agency'
  status.value = editing ? 'agencyUpdated' : 'agencySaved'
  pending.value = { kind: 'profile' }
  if (profile.value) {
    const updated = editing
      ? agencies.value.map(agency => agency.id === saved.id ? saved : agency)
      : [...agencies.value, saved]
    profile.value = { ...profile.value, agencies: updated }
  }
  await router.push(localePath('/access'))
  await retry()
}
async function createAccount() {
  if (busy.value) return
  clearFeedback()
  const parsed = z.object({ name: z.string().trim().min(1).max(120), email: z.email().max(254), password: z.string().min(12).max(128) })
    .safeParse({ ...accountDraft, email: accountDraft.email.trim() })
  if (!parsed.success) { failure.value = 'invalid'; return }
  const created = await run(() => adminRequest('/v1/access/accounts', staffAccount, { method: 'POST', body: parsed.data }))
  if (!created) return
  Object.assign(accountDraft, emptyAccount)
  roleDraft.userId = created.id
  return refreshAccess('accountSaved')
}
function resetRole() {
  clearFeedback()
  roleDraft.role = currentRole.value
}
function discardDraft() {
  if (!pending.value) clearFeedback()
  if (view.value === 'accounts') Object.assign(accountDraft, emptyAccount)
  if (view.value === 'keys') resetKey()
  if (view.value === 'roles') roleDraft.role = currentRole.value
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
  clearFeedback()
  const body = grantCommand({ access: access.value, agencyIds: roleAgencies.value.map(item => item.id) }, roleDraft)
  if (!body) {
    failure.value = 'invalid'
    const field = !roleDraft.userId ? 'user' : !roleDraft.agencyId ? 'agency' : 'role'
    await nextTick()
    roleForm.value?.querySelector('[name="' + field + '"]')?.shadowRoot?.querySelector('select')?.focus()
    return
  }
  await run(() => adminRequest('/v1/access/grants', z.unknown(), { method: 'PUT', body }))
  if (!failure.value) await refreshAccess('roleSaved')
}
async function chooseKeyAgency(event: Event) {
  const control = event.currentTarget
  const next = adminInput(event)
  if (keyDraft.agencyId === next) return
  if (!await guard()) {
    if (control && 'value' in control) control.value = keyDraft.agencyId
    return
  }
  clearFeedback()
  keyDraft.agencyId = next
}
async function issueKey() {
  if (busy.value) return
  clearFeedback()
  target.value = undefined
  const id = productionId.safeParse(keyDraft.connectionId.trim())
  if (!id.success || !keyDraft.agencyId || !keyDraft.operations.length) { failure.value = 'invalid'; return }
  const key = await run(() => adminRequest('/v1/access/keys', issuedKey, {
    method: 'POST', body: { agencyId: keyDraft.agencyId, connectionId: id.data, operations: keyDraft.operations },
  }))
  if (!key) {
    connectionConflict.value = failure.value === 'conflict'
    return
  }
  secret.value = key.token
  keyDraft.connectionId = ''
  await nextTick()
  keyDialog.value?.showModal()
  return refreshAccess('issuedKey')
}
async function revokeKey() {
  const key = target.value
  revokeDialog.value?.close()
  if (busy.value || !key) return
  clearFeedback()
  const result = await run(() => adminRequest(`/v1/access/keys/${key.id}`, z.object({ revoked: z.literal(true) }), { method: 'DELETE', body: {} }))
  if (result) await refreshAccess('keyRevoked')
}
</script>

<template>
  <DemoPageHeading :title="t('access')" />
  <p v-if="busy && !access" role="status">{{ copy.loading }}</p>
  <template v-else-if="!access">
    <AdminRequestError :code="readFailure" />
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
          <NuxtLink v-if="task === 'agencies' && !pending" :to="localePath('/access?view=new-agency')">{{ copy.createAgency }}</NuxtLink>
        </div>
        <p v-if="pending && matchingScope && status && !secret" role="status">{{ copy[status] }}</p>
        <div v-if="pending && readFailure" ref="recovery" tabindex="-1">
          <AdminRequestError v-if="readFailure === 'expired' || readFailure === 'forbidden'" :code="readFailure" />
          <gcds-error-message v-else message-id="access-refresh-error" :lang="locale">
            {{ pending.kind === 'profile' ? copy.agencyRefreshFailed : copy.accessRefreshFailed }}
          </gcds-error-message>
          <gcds-button button-role="secondary" :lang="locale" @gcdsClick="retry">{{ copy.retry }}</gcds-button>
        </div>
        <p v-else-if="pending">{{ copy.loading }}</p>
        <template v-if="task === 'agencies'">
          <p v-if="!pending && (status === 'agencySaved' || status === 'agencyUpdated')" role="status">{{ copy[status] }}</p>
          <ul v-if="agencies.length" class="access-records">
            <li v-for="agency in agencies" :key="agency.id">
              <strong :lang="locale">{{ agency.name[locale] }}</strong>
              <p>{{ copy[agency.source] }} · {{ displayRecordId('agency', agency.id) }}</p>
              <div class="production-actions">
                <NuxtLink :to="localePath('/access?view=edit-agency&agency=' + agency.id)" custom v-slot="{ href, navigate }">
                  <a :id="'edit-' + displayRecordId('agency', agency.id)" :href="pending ? undefined : href ?? undefined"
                    :role="pending ? 'link' : undefined" :aria-disabled="pending ? 'true' : undefined"
                    :tabindex="pending ? -1 : undefined" @click="!pending && navigate($event)">
                    {{ copy.edit }} · {{ agency.name[locale] }}
                  </a>
                </NuxtLink>
                <NuxtLink v-if="!pending" :to="localePath('/access?view=keys&agency=' + agency.id)">
                  {{ copy.keys }} · {{ agency.name[locale] }}
                </NuxtLink>
                <NuxtLink v-if="!pending" :to="localePath(delegationPath('roles', agency.id))">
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
        <AdminAgencyForm ref="agencyForm" v-else-if="!pending && (task === 'new-agency' || task === 'edit-agency')" :key="task + selectedAgency?.id"
          :agency="task === 'edit-agency' ? selectedAgency : undefined" @saved="agencyCommitted" />
        <template v-else-if="!pending && view === 'accounts'">
          <ul class="access-records"><li v-for="account in access.accounts" :key="account.id">{{ account.name }} · {{ account.email }}<span v-if="account.isRoot"> · {{ copy.root }}</span></li></ul>
          <form class="production-form" novalidate @submit.prevent.stop="createAccount">
            <AdminRequestError v-if="failure !== 'conflict'" :code="failure" />
            <p v-if="status === 'accountSaved'" role="status">{{ copy.accountSaved }}</p>
            <gcds-input input-id="access-name" :readonly="busy" name="name" :label="copy.fullName" :lang="locale" required validate-on="other"
              :value="accountDraft.name" @gcdsInput="accountDraft.name = adminInput($event)" />
            <gcds-input input-id="access-email" :readonly="busy" name="email" :label="copy.email" :lang="locale" type="email" required validate-on="other"
              :error-message="failure === 'conflict' ? copy.emailInUse : ''" :value="accountDraft.email" @gcdsInput="clearFeedback(); accountDraft.email = adminInput($event)" />
            <gcds-input input-id="access-password" :readonly="busy" name="password" :label="copy.password" :hint="copy.passwordHint" :lang="locale"
            type="password" autocomplete="new-password" required validate-on="other" :value="accountDraft.password"
            @gcdsInput="accountDraft.password = adminInput($event)" />
            <div><gcds-button type="submit" :lang="locale" :disabled="busy">{{ copy.createAccount }}</gcds-button></div>
          </form>
        </template>
        <template v-else-if="!pending && view === 'roles'">
          <template v-if="roleAgency">
            <h3>{{ copy.currentRoles }} · {{ roleAgency.name[locale] }}</h3>
            <ul v-if="grants.length" class="access-records" :aria-label="copy.currentRoles">
              <li v-for="grant in grants" :key="grant.id">{{ grant.name }} · {{ grant.email }} · {{ copy[grant.role] }}</li>
            </ul>
            <p v-else>{{ copy.noRoles }}</p>
          </template>
          <p v-if="!people.length || !agencies.length">{{ copy.rolePrerequisites }}</p>
          <form v-else ref="roleForm" class="production-form" novalidate @submit.prevent.stop="saveRole">
            <AdminRequestError :code="failure" />
            <p v-if="status === 'roleSaved' || status === 'accountSaved'" role="status">{{ copy[status] }}</p>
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
              :required="!busy" :disabled="busy" validate-on="other" @gcdsChange="clearFeedback(); roleDraft.role = adminInput($event)">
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
        <template v-else-if="!pending && view === 'keys'">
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
              <AdminRequestError v-if="!connectionConflict" :code="failure" />
              <p v-if="!secret && (status === 'keyRevoked' || status === 'issuedKey')" role="status">{{ copy[status] }}</p>
              <gcds-select v-if="!keyAgency" select-id="access-key-agency" name="keyAgency" :label="copy.agency" :lang="locale" :value="keyDraft.agencyId"
                :required="!busy" :disabled="busy" validate-on="other" @gcdsChange="chooseKeyAgency">
                <option value="">{{ copy.choose }}</option>
                <option v-for="agency in agencies" :key="agency.id" :value="agency.id">{{ agency.name[locale] }}</option>
              </gcds-select>
              <gcds-input input-id="access-connection" :readonly="busy" name="connection" :label="copy.connectionId" :lang="locale"
                required validate-on="other" :error-message="connectionConflict ? copy.connectionInUse : ''"
                :value="keyDraft.connectionId" @gcdsInput="clearFeedback(); keyDraft.connectionId = adminInput($event)" />
              <p>{{ copy['connection:read'] }}</p>
              <div><gcds-button ref="issueButton" type="submit" :lang="locale" :disabled="busy">{{ copy.issueKey }}</gcds-button></div>
            </form>
          </template>
        </template>
      </section>
    </div>
  </template>
  <dialog ref="discardDialog" aria-labelledby="access-discard-title" @cancel.prevent="resolveDiscard(false)">
    <h2 id="access-discard-title">{{ t('discardTitle') }}</h2>
    <p>{{ t('discardDescription') }}</p>
    <div class="dialog-actions">
      <gcds-button autofocus :lang="locale" button-role="secondary" @gcdsClick="resolveDiscard(false)">{{ t('cancel') }}</gcds-button>
      <gcds-button :lang="locale" button-role="danger" @gcdsClick="discardDraft">{{ t('discardConfirm') }}</gcds-button>
    </div>
  </dialog>
  <dialog ref="keyDialog" aria-labelledby="issued-key-title" @cancel.prevent="clearSecret" @close="secret = ''; restoreIssueFocus()">
    <h2 id="issued-key-title">{{ copy.issuedKey }}</h2>
    <p>{{ copy.oneTime }}</p>
    <gcds-input v-if="secret" input-id="issued-key" name="issued-key" :label="copy.keyValue" :value="secret"
      :lang="locale" autocomplete="off" readonly />
    <div class="dialog-actions"><gcds-button autofocus :lang="locale" @gcdsClick="clearSecret">{{ copy.hideKey }}</gcds-button></div>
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

<script setup lang="ts">
import type { AccessError, AgencyMember, FundingAgency } from '~/domain/tenancy'
import { accessCopy } from '~/locales/access'

const props = defineProps<{ agency: FundingAgency; root: boolean }>()
const emit = defineEmits<{ dirty: [value: boolean] }>()
const { locale } = useLocale()
const tenancy = useAdminTenancy()
const messages = computed(() => accessCopy(locale.value))
const members = computed(() => tenancy.membersFor(props.agency.id))
const draft = reactive({ name: '', email: '' })
const editing = shallowRef<AgencyMember | null>(null)
const pendingRemoval = shallowRef<AgencyMember | null>(null)
const error = ref<AccessError | null>(null)
const feedback = ref<'granted' | 'added' | 'edited' | 'revoked' | 'removed' | null>(null)
const status = useTemplateRef('status')
const editorTitle = useTemplateRef('editorTitle')
const dialog = useTemplateRef('dialog')
const cancelRemovalButton = useTemplateRef<HTMLElement>('cancelRemovalButton')
const nameInput = useTemplateRef<HTMLElement>('nameInput')
const emailInput = useTemplateRef<HTMLElement>('emailInput')

const dirty = computed(() => draft.name !== (editing.value?.name ?? '') || draft.email !== (editing.value?.email ?? ''))
watch(dirty, value => emit('dirty', value), { flush: 'sync' })

function clearDraft() {
  editing.value = null
  draft.name = ''
  draft.email = ''
  error.value = null
}

async function editMember(member: AgencyMember) {
  editing.value = member
  draft.name = member.name
  draft.email = member.email
  error.value = null
  await nextTick()
  editorTitle.value?.focus()
}

async function saveMember() {
  feedback.value = null
  const current = editing.value
  error.value = current
    ? tenancy.changeMember(props.agency.id, { kind: 'edit', id: current.id, ...draft })
    : tenancy.addMember(props.agency.id, draft)
  if (error.value) {
    await nextTick()
    if (error.value === 'invalidName') nameInput.value?.focus()
    if (error.value === 'invalidEmail' || error.value === 'duplicateEmail') emailInput.value?.focus()
    return
  }
  clearDraft()
  feedback.value = props.root ? 'granted' : current ? 'edited' : 'added'
  await nextTick()
  status.value?.focus()
}

async function confirmRemoval(member: AgencyMember) {
  pendingRemoval.value = member
  await nextTick()
  dialog.value?.showModal()
  cancelRemovalButton.value?.focus()
}

async function cancelEdit() {
  clearDraft()
  await nextTick()
  editorTitle.value?.focus()
}

async function removeMember() {
  const member = pendingRemoval.value
  if (!member) return
  dialog.value?.close()
  feedback.value = null
  error.value = tenancy.changeMember(props.agency.id, { kind: 'remove', id: member.id })
  if (error.value) {
    await nextTick()
    editorTitle.value?.focus()
    return
  }
  if (editing.value?.id === member.id) clearDraft()
  feedback.value = props.root ? 'revoked' : 'removed'
  await nextTick()
  status.value?.focus()
}
</script>

<template>
  <section aria-labelledby="access-people-heading">
    <h2 id="access-people-heading">{{ root ? messages.administrators : messages.staff }} · {{ agency.name }}</h2>
    <p ref="status" class="feedback" role="status" tabindex="-1">{{ feedback ? messages[feedback] : '' }}</p>
    <ul v-if="members.length" class="people-list">
      <li v-for="member in members" :key="member.id">
        <div class="person">
          <strong>{{ member.name }}</strong>
          <span>{{ member.email }}</span>
        </div>
        <div class="actions">
          <gcds-button v-if="!root" type="button" button-role="secondary" :disabled="dirty" :lang="locale" @gcdsClick="editMember(member)">
            {{ messages.edit }}<span class="sr-only"> · {{ member.name }}</span>
          </gcds-button>
          <gcds-button type="button" button-role="danger" :lang="locale" @gcdsClick="confirmRemoval(member)">
            {{ root ? messages.revoke : messages.remove }}<span class="sr-only"> · {{ member.name }}</span>
          </gcds-button>
        </div>
      </li>
    </ul>
    <p v-else>{{ root ? messages.noAdministrators : messages.noStaff }}</p>

    <h3 id="access-editor-title" ref="editorTitle" tabindex="-1">{{ root ? messages.grant : editing ? messages.editStaff : messages.add }}</h3>
    <form class="person-form" aria-labelledby="access-editor-title" novalidate @submit.prevent.stop="saveMember">
      <gcds-input ref="nameInput" input-id="access-person-name" name="access-person-name" :lang="locale"
        :label="messages.name" required :maxlength="100" validate-on="other" :value="draft.name"
        :error-message="error === 'invalidName' ? messages.invalidName : ''" @gcdsInput="draft.name = $event.detail; error = null" />
      <gcds-input ref="emailInput" input-id="access-person-email" name="access-person-email" :lang="locale"
        :label="messages.email" type="email" required :maxlength="254" validate-on="other" :value="draft.email"
        :error-message="error === 'invalidEmail' || error === 'duplicateEmail' ? messages[error] : ''"
        @gcdsInput="draft.email = $event.detail; error = null" />
      <p v-if="error === 'unavailable'" role="alert">{{ messages.unavailable }}</p>
      <div class="actions">
        <gcds-button type="submit" :lang="locale">{{ root ? messages.grant : editing ? messages.save : messages.add }}</gcds-button>
        <gcds-button v-if="dirty || editing" type="button" button-role="secondary" :lang="locale" @gcdsClick="cancelEdit">
          {{ messages.cancel }}
        </gcds-button>
      </div>
    </form>

    <dialog ref="dialog" aria-labelledby="access-removal-title" aria-describedby="access-removal-description"
      @close="pendingRemoval = null">
      <h2 id="access-removal-title">{{ root ? messages.revokeTitle : messages.removeTitle }}</h2>
      <p v-if="pendingRemoval" id="access-removal-description">
        {{ root ? messages.revokeDescription(pendingRemoval.name, agency.name) : messages.removeDescription(pendingRemoval.name, agency.name) }}
      </p>
      <div class="dialog-actions">
        <gcds-button type="button" button-role="secondary" ref="cancelRemovalButton" :lang="locale" @gcdsClick="dialog?.close()">{{ messages.cancel }}</gcds-button>
        <gcds-button type="button" button-role="danger" :lang="locale" @gcdsClick="removeMember">{{ root ? messages.revoke : messages.remove }}</gcds-button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.people-list { margin: 0; padding: 0; list-style: none; }
.people-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; border-block-start: 1px solid #d6d9dc; padding-block: 1rem; }
.person, .person-form { min-width: 0; display: grid; overflow-wrap: anywhere; }
.person-form { max-width: 36rem; gap: 1rem; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
.feedback:empty { margin: 0; }
.sr-only { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; white-space: nowrap; }
</style>

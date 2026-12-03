<script setup lang="ts">
import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { z } from 'zod'
import { catalogueApi, publicationsSchema, useApplicantSubjectLabels } from '~/domain/applicant-business'
import { organizationApi, subjectGrantRole } from '~/domain/applicant-organization'
import type { organizationDetailSchema } from '~/domain/applicant-organization'

const props = defineProps<{ organization: z.infer<typeof organizationDetailSchema>; name: string }>()
const emit = defineEmits<{ saved: [] }>()
const { locale, t } = usePortalLocale()
const subjectLabel = useApplicantSubjectLabels()
const { data, status, load } = useApplicantResource(catalogueApi(props.organization.id, 'agreement'), publicationsSchema)
const key = (item: { agencyId: string; link: { contextId: string } }) => JSON.stringify([item.agencyId, item.link.contextId])
const selection = ref('')
const agreement = computed(() => data.value?.find(item => key(item) === selection.value) ?? data.value?.[0])
const subjects = ['agreement', 'claim', 'forecast'] as const
const level = subjectGrantRole.or(z.literal('none'))
const labels = computed(() => ({
  none: t('No access', 'Aucun accès'), viewer: t('Viewer', 'Lecteur'),
  contributor: t('Contributor', 'Contributeur'), manager: t('Manager', 'Gestionnaire'),
}))
const editor = ref<{ userId: string; subject: typeof subjects[number]; role: z.infer<typeof level> }>()
const editorHeading = useTemplateRef<HTMLElement>('editorHeading')
const selectedMember = computed(() => props.organization.members.find(member => member.id === editor.value?.userId))
const pending = ref(false)
const feedback = ref<'saved' | 'error'>()
let opener: HTMLElement | undefined
function roleFor(userId: string, subject: string) {
  return props.organization.grants.find(grant => grant.userId === userId && grant.kind === 'agreement'
    && grant.agencyId === agreement.value?.agencyId && grant.recordId === agreement.value?.link.contextId
    && grant.subject === subject)?.role ?? 'none'
}
const columns = computed(() => [
  { field: 'person', header: t('Person', 'Personne'), rowHeader: true },
  ...subjects.map(subject => ({ field: subject, header: subjectLabel(subject) })),
  ...(props.organization.role === 'owner' ? [{ field: 'actions', header: t('Actions', 'Actions'), slotted: true }] : []),
])
const rows = computed(() => {
  if (props.organization.role !== 'owner') {
    const grant = props.organization.grants.find(item => item.kind === 'agreement'
      && item.agencyId === agreement.value?.agencyId && item.recordId === agreement.value?.link.contextId)
    return [{ id: grant?.userId ?? '', person: props.name, ...Object.fromEntries(subjects.map(subject =>
      [subject, labels.value[grant ? roleFor(grant.userId, subject) : 'none']])) }]
  }
  return props.organization.members.map(member => ({ id: member.id, person: member.name,
    ...Object.fromEntries(subjects.map(subject => [subject, labels.value[roleFor(member.id, subject)]])),
  }))
})
function choose(event: Event) {
  if (!(event instanceof CustomEvent) || typeof event.detail !== 'string' || pending.value) return
  selection.value = event.detail
  editor.value = undefined
  feedback.value = undefined
}
async function open(event: Event, userId: string) {
  if (pending.value) return
  opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  editor.value = { userId, subject: 'agreement', role: roleFor(userId, 'agreement') }
  feedback.value = undefined
  await nextTick()
  editorHeading.value?.focus()
}
function close() {
  editor.value = undefined
  opener?.focus()
}
function chooseSubject(event: Event) {
  if (!(event instanceof CustomEvent) || !editor.value) return
  const subject = subjects.find(subject => subject === event.detail)
  if (subject) editor.value = { ...editor.value, subject, role: roleFor(editor.value.userId, subject) }
}
function chooseRole(event: Event) {
  if (!(event instanceof CustomEvent) || !editor.value) return
  const role = level.safeParse(event.detail)
  if (role.success) editor.value.role = role.data
}
async function save() {
  if (!editor.value || !agreement.value || pending.value) return
  const { userId, subject, role } = editor.value
  pending.value = true
  feedback.value = undefined
  try {
    await $fetch(organizationApi(props.organization.id) + '/grants', { method: 'PUT', body: {
      kind: 'agreement', userId, subject, role: role === 'none' ? null : role,
      agencyId: agreement.value.agencyId, recordId: agreement.value.link.contextId,
    } })
    feedback.value = 'saved'
    emit('saved')
    close()
  } catch {
    feedback.value = 'error'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <gcds-heading tag="h2">{{ t('People', 'Personnes') }}</gcds-heading>
  <ApplicantResourceNotice v-if="status !== 'ready'" :state="status" @retry="load" />
  <p v-else-if="!agreement">{{ t('No agreements are available for this organization.', 'Aucune entente n’est disponible pour cette organisation.') }}</p>
  <template v-else>
    <gcds-select select-id="permissions-agreement" name="agreement" :label="t('Select an agreement', 'Sélectionnez une entente')"
      :lang="locale" :value="key(agreement)" :disabled="pending" @gcdsChange="choose">
      <option v-for="item in data" :key="key(item)" :value="key(item)">
        {{ item.context.title[locale] }} · {{ item.context.agreementNumber ?? displayRecordId('agreement', item.link.contextId) }}
      </option>
    </gcds-select>
    <p v-if="feedback === 'saved'" role="status">{{ t('Permissions saved.', 'Permissions enregistrées.') }}</p>
    <gcds-table :lang="locale" :columns.prop="columns" :data.prop="rows">
      <template v-if="organization.role === 'owner'">
        <div v-for="(row, index) in rows" :key="row.id" :slot="`cell-${index}-actions`">
          <gcds-button :lang="locale" size="small" button-role="secondary" :aria-expanded="editor?.userId === row.id"
            :disabled="pending" @gcdsClick="open($event, row.id)">{{ t('Edit', 'Modifier') }} · {{ row.person }}</gcds-button>
        </div>
      </template>
    </gcds-table>
    <section v-if="editor && selectedMember" class="permission-editor" aria-labelledby="permission-editor-title">
      <h3 id="permission-editor-title" ref="editorHeading" tabindex="-1">{{ t('Edit permissions', 'Modifier les permissions') }}</h3>
      <p>{{ selectedMember.name }}</p>
      <form @submit.prevent.stop="save">
        <gcds-error-message v-if="feedback === 'error'" message-id="permissions-error" role="alert">
          {{ t('Permissions could not be saved. Try again.', 'Impossible d’enregistrer les permissions. Réessayez.') }}
        </gcds-error-message>
        <gcds-select select-id="permission-subject" name="subject" :label="t('Subject', 'Sujet')" :lang="locale"
          :value="editor.subject" :disabled="pending" @gcdsChange="chooseSubject">
          <option v-for="subject in subjects" :key="subject" :value="subject">{{ subjectLabel(subject) }}</option>
        </gcds-select>
        <gcds-select select-id="permission-level" name="role" :label="t('Permission level', 'Niveau de permission')" :lang="locale"
          :value="editor.role" :disabled="pending" @gcdsChange="chooseRole">
          <option v-for="(label, role) in labels" :key="role" :value="role">{{ label }}</option>
        </gcds-select>
        <div class="funding-actions">
          <gcds-button type="submit" :lang="locale" :disabled="pending">{{ t('Save permissions', 'Enregistrer les permissions') }}</gcds-button>
          <gcds-button type="button" button-role="secondary" :lang="locale" :disabled="pending" @gcdsClick="close">{{ t('Cancel', 'Annuler') }}</gcds-button>
        </div>
      </form>
    </section>
  </template>
</template>

<style scoped>
.permission-editor { border-inline-start: 3px solid #507293; padding-inline-start: 1rem; margin-block: 1.5rem; }
</style>

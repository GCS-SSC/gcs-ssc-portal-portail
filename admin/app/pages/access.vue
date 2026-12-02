<script setup lang="ts">
import AgencyPeople from '~/components/access/AgencyPeople.vue'
import { agencySourceSchema } from '~/domain/tenancy'
import type { AccessError, FundingAgency } from '~/domain/tenancy'
import { accessCopy } from '~/locales/access'

const { locale } = useLocale()
const messages = computed(() => accessCopy(locale.value))
const { activeAgency, agencies, isRoot, actorId, storageStatus, createAgency } = useAdminTenancy()
const demo = useAdminDemo()
const { resetGeneration } = demo
const selectedId = ref('')
const rosterDirty = ref(false)
const name = ref('')
const source = ref<FundingAgency['source']>('manual')
const error = ref<AccessError | null>(null)
const created = ref(false)
const status = useTemplateRef('status')
const nameInput = useTemplateRef<HTMLElement>('nameInput')
const selected = computed(() => isRoot.value ? agencies.value.find(agency => agency.id === selectedId.value) : activeAgency.value)
const sourceOptions = computed(() => JSON.stringify(agencySourceSchema.options.map(value => ({
  id: `access-source-${value}`, value, label: messages.value[value], checked: source.value === value
}))))
const dirty = computed(() => !!name.value || source.value !== 'manual' || rosterDirty.value)
watch(dirty, value => demo.setDirty(value), { flush: 'sync' })
onBeforeUnmount(() => demo.setDirty(false))

function clearAgencyDraft() {
  name.value = ''
  source.value = 'manual'
  error.value = null
}

watch([actorId, resetGeneration], () => {
  clearAgencyDraft()
  selectedId.value = ''
  rosterDirty.value = false
  created.value = false
})

function updateSource(event: CustomEvent<unknown>) {
  const parsed = agencySourceSchema.safeParse(event.detail)
  if (parsed.success) source.value = parsed.data
}

async function selectOrganization(event: CustomEvent<string>) {
  const value = event.detail
  if (value === selectedId.value) return
  const select = event.currentTarget
  if (rosterDirty.value && !await demo.requestDiscard()) {
    if (select instanceof HTMLElement && 'value' in select) select.value = selectedId.value
    return
  }
  rosterDirty.value = false
  selectedId.value = value
}

async function addAgency() {
  if (rosterDirty.value && !await demo.requestDiscard()) return
  created.value = false
  const result = createAgency({ name: name.value, source: source.value })
  error.value = result.error
  if (result.error) {
    await nextTick()
    nameInput.value?.focus()
    return
  }
  rosterDirty.value = false
  selectedId.value = result.id
  clearAgencyDraft()
  created.value = true
  await nextTick()
  status.value?.focus()
}
</script>

<template>
  <div class="access-page">
    <DemoPageHeading :title="messages.title" />
    <p>{{ isRoot ? messages.rootIntro : messages.agencyIntro }}</p>
    <p>{{ messages.simulated }}</p>
    <div v-if="storageStatus !== 'ready'" role="status">
      <gcds-notice :lang="locale" notice-role="warning" notice-title-tag="h2"
        :notice-title="storageStatus === 'recovery' ? messages.recoveryTitle : messages.temporaryTitle">
        <p>{{ storageStatus === 'recovery' ? messages.recovery : messages.temporary }}</p>
      </gcds-notice>
    </div>

    <template v-if="isRoot">
      <h2 id="access-create-title">{{ messages.createAgency }}</h2>
      <form :key="resetGeneration" class="access-form" aria-labelledby="access-create-title" novalidate @submit.prevent.stop="addAgency">
        <gcds-input ref="nameInput" input-id="access-agency-name" name="access-agency-name" :lang="locale"
          :label="messages.agencyName" :value="name" required :maxlength="100" validate-on="other"
          :error-message="error ? messages[error] : ''" @gcdsInput="name = $event.detail; error = null" />
        <gcds-radios name="access-agency-source" :lang="locale" :legend="messages.agencySource" :hint="messages.sourceHint"
          :value="source" :options="sourceOptions" required validate-on="other" @gcdsChange="updateSource" />
        <div class="actions">
          <gcds-button type="submit" :lang="locale">{{ messages.create }}</gcds-button>
          <gcds-button v-if="name || source !== 'manual'" type="button" :lang="locale" button-role="secondary"
            @gcdsClick="clearAgencyDraft">{{ messages.cancel }}</gcds-button>
        </div>
      </form>
      <p ref="status" class="feedback" role="status" tabindex="-1">{{ created ? messages.agencyCreated : '' }}</p>

      <form v-if="agencies.length" class="access-form agency-picker" novalidate @submit.prevent.stop>
        <gcds-select select-id="access-agency" name="access-agency" :lang="locale" :label="messages.selectAgency" :value="selectedId"
          validate-on="other" @gcdsChange="selectOrganization">
          <option value="">{{ messages.chooseAgency }}</option>
          <option v-for="agency in agencies" :key="agency.id" :value="agency.id">{{ agency.name }} · {{ messages[agency.source] }}</option>
        </gcds-select>
      </form>
      <p v-if="!selected">{{ agencies.length ? messages.noAgencySelected : messages.noAgencies }}</p>
    </template>
    <p v-else-if="!activeAgency">{{ messages.noActiveAgency }}</p>

    <AgencyPeople v-if="selected" :key="`${resetGeneration}:${actorId}:${selected.id}`" :agency="selected" :root="isRoot" @dirty="rosterDirty = $event" />
  </div>
</template>

<style scoped>
.access-page p { max-width: 65ch; }
.access-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; max-width: 36rem; }
.access-form > * { min-width: 0; }
.agency-picker { margin-block-start: 2rem; }
.actions { display: flex; flex-wrap: wrap; gap: .75rem; }
.feedback:empty { margin: 0; }
</style>

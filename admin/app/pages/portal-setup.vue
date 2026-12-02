<script setup lang="ts">
import {
  contactEmailLimit, displayNameLimit, extensionPortalProfile, manualPortalProfile, portalProfileSchema, welcomeLimit
} from '~/domain/portalSetup'
import type { PortalProfile } from '~/domain/portalSetup'
import { portalSetupCopy } from '~/locales/portalSetup'

const { locale } = useLocale()
const copy = computed(() => portalSetupCopy(locale.value))
const { activeAgency, isRoot, savedProfile, save, storageStatus } = usePortalSetup()
const agency = computed(() => isRoot.value ? null : activeAgency.value)
const demo = useAdminDemo()

const emptyProfile: PortalProfile = { displayEn: '', displayFr: '', welcomeEn: '', welcomeFr: '', email: '' }
const committed = computed(() => {
  if (agency.value?.source === 'extension') {
    return agency.value.id === 'agency-extension' ? extensionPortalProfile : undefined
  }
  return savedProfile.value ?? (agency.value?.id === 'agency-manual' ? manualPortalProfile : undefined)
})
const draft = ref<PortalProfile>({ ...emptyProfile })
const attempted = ref(false)
const feedback = ref<'saved' | 'cancelled' | null>(null)
const fields = [
  { key: 'displayEn', limit: displayNameLimit, kind: 'text' },
  { key: 'displayFr', limit: displayNameLimit, kind: 'text' },
  { key: 'welcomeEn', limit: welcomeLimit, kind: 'textarea' },
  { key: 'welcomeFr', limit: welcomeLimit, kind: 'textarea' },
  { key: 'email', limit: contactEmailLimit, kind: 'email' }
] satisfies { key: keyof PortalProfile, limit: number, kind: 'text' | 'textarea' | 'email' }[]
const validation = computed(() => portalProfileSchema.safeParse(draft.value))
const dirty = computed(() => agency.value?.source === 'manual' &&
  fields.some(({ key }) => draft.value[key] !== (committed.value ?? emptyProfile)[key]))
const summary = useTemplateRef<HTMLElement>('summary')
const languages = ['en', 'fr'] as const

function load() {
  draft.value = { ...(committed.value ?? emptyProfile) }
  attempted.value = false
  feedback.value = null
}

function fieldError(key: keyof PortalProfile) {
  if (!attempted.value || validation.value.success) return ''
  const issue = validation.value.error.issues.find(issue => issue.path[0] === key)
  if (!issue) return ''
  if (!draft.value[key].trim()) return copy.value.required
  return issue.code === 'too_big' ? copy.value.tooLong : copy.value.invalidEmail
}

const errorLinks = computed(() => Object.fromEntries(fields.flatMap(({ key }) => {
  const error = fieldError(key)
  return error ? [[`#portal-setup-${key}`, `${copy.value[key]} — ${error}`]] : []
})))

function update(key: keyof PortalProfile, event: Event) {
  const target = event.target
  if (target && 'value' in target && typeof target.value === 'string') {
    draft.value[key] = target.value
    feedback.value = null
  }
}

async function submit() {
  if (agency.value?.source !== 'manual' || storageStatus.value === 'recovery') return
  feedback.value = null
  attempted.value = true
  if (!validation.value.success) {
    await nextTick()
    summary.value?.focus()
    return
  }
  const result = save(agency.value.id, validation.value.data)
  if (result === 'ready' || result === 'temporary') {
    load()
    if (result === 'ready') feedback.value = 'saved'
  }
}

function cancel() {
  load()
  feedback.value = 'cancelled'
}

watch([() => agency.value?.id, demo.resetGeneration], load, { immediate: true })
watch(dirty, demo.setDirty, { flush: 'sync' })
onBeforeUnmount(() => demo.setDirty(false))
</script>

<template>
  <div class="portal-setup">
    <DemoPageHeading :title="copy.title" />
    <p v-if="!agency">{{ isRoot ? copy.root : copy.noAgency }}</p>
    <template v-else>
      <h2>{{ agency.name }}</h2>
      <p>{{ agency.source === 'manual' ? copy.manual : copy.extension }}</p>

      <div class="setup-profile">
        <div v-if="agency.source === 'manual'">
          <div v-if="storageStatus !== 'ready'" class="storage-feedback" role="status">
            {{ copy[storageStatus] }}
          </div>
          <form v-if="storageStatus !== 'recovery'" :key="agency.id" novalidate @submit.prevent.stop="submit">
            <gcds-error-summary
              v-if="attempted && !validation.success" ref="summary" tabindex="-1"
              :heading="copy.invalid" :error-links="JSON.stringify(errorLinks)" :listen="false" :lang="locale"
            />
            <div class="setup-fields">
              <div v-for="{ key, limit, kind } in fields" :key="key" :class="{ 'email-field': key === 'email' }">
                <gcds-textarea
                  v-if="kind === 'textarea'" :id="`portal-setup-${key}`" :textarea-id="`portal-setup-${key}`"
                  :name="key" :label="copy[key]" :value="draft[key]" :maxlength="limit" rows="3"
                  :error-message="fieldError(key)" :lang="locale" required validate-on="other"
                  @gcdsInput="update(key, $event)"
                />
                <gcds-input
                  v-else :id="`portal-setup-${key}`" :input-id="`portal-setup-${key}`"
                  :name="key" :label="copy[key]" :value="draft[key]" :maxlength="limit" :type="kind"
                  :error-message="fieldError(key)" :lang="locale" required validate-on="other"
                  @gcdsInput="update(key, $event)"
                />
              </div>
            </div>
            <div class="actions">
              <gcds-button type="submit" :lang="locale">{{ copy.save }}</gcds-button>
              <gcds-button type="button" button-role="secondary" :lang="locale" @gcdsClick="cancel">{{ copy.cancel }}</gcds-button>
            </div>
            <div role="status">{{ feedback ? copy[feedback] : '' }}</div>
          </form>
        </div>
        <section v-if="agency.source === 'extension' && committed" class="profile" aria-labelledby="portal-setup-preview">
          <h3 id="portal-setup-preview">{{ copy.provided }}</h3>
          <div v-for="language in languages" :key="language" class="preview-language" :lang="language">
            <div class="preview-name">{{ language === 'en' ? committed.displayEn : committed.displayFr }}</div>
            <p class="welcome">{{ language === 'en' ? committed.welcomeEn : committed.welcomeFr }}</p>
          </div>
          <dl>
            <dt>{{ copy.email }}</dt>
            <dd>{{ committed.email }}</dd>
          </dl>
        </section>
        <p v-else-if="agency.source === 'extension'">{{ copy.noProfile }}</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.portal-setup > p { max-width: var(--gcds-text-character-limit); }
.setup-profile { max-width: 48rem; }
.setup-fields { display: grid; column-gap: 1rem; }
.actions { display: flex; flex-wrap: wrap; gap: .75rem; margin-block-end: 1rem; }
.storage-feedback { border-inline-start: .25rem solid var(--gcds-color-yellow-600); padding-inline-start: .75rem; margin-block-end: 1rem; }
.profile { max-width: 42rem; overflow-wrap: anywhere; }
.profile h3 { margin-block: 0 1rem; }
.preview-language { border: 1px solid var(--gcds-color-grayscale-200); margin-block-end: 1rem; }
.preview-name { background: var(--gcds-bg-primary); color: var(--gcds-text-light); font-weight: 700; padding: .5rem .75rem; }
.welcome { white-space: pre-wrap; padding: .75rem; margin: 0; }
.profile dt { font-weight: 700; }
.profile dd { margin-inline-start: 0; }
@media (min-width: 42rem) {
  .setup-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .email-field { grid-column: 1 / -1; }
}
</style>

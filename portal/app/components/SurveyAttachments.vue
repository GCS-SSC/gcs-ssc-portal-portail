<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import type { AttachmentMetadata } from '../survey'
const props = defineProps<{ modelValue: AttachmentMetadata[]; locale: 'en' | 'fr'; readonly?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: AttachmentMetadata[]] }>()
const uploaderKey = ref(0)
const instanceId = useId()
const uploaderId = `${instanceId}-uploader`
const hostId = `${instanceId}-host`
const t = (en: string, fr: string) => props.locale === 'fr' ? fr : en
async function select(event: Event) {
  const target = event.target
  if (!(target instanceof HTMLElement) || !('files' in target) || !(target.files instanceof FileList)) return
  let next = props.modelValue.length + 1
  const additions = Array.from(target.files).map(file => {
    while (props.modelValue.some(item => item.id === `attachment-${next}`)) next++
    return { id: `attachment-${next++}`, name: file.name, size: file.size, type: file.type }
  })
  emit('update:modelValue', [...props.modelValue, ...additions])
  uploaderKey.value++
  await focusUploader()
}
async function focusUploader() {
  await nextTick()
  const host = document.getElementById(hostId)
  await customElements.whenDefined('gcds-file-uploader')
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  host?.shadowRoot?.querySelector('input')?.focus()
}
async function remove(id: string) {
  emit('update:modelValue', props.modelValue.filter(item => item.id !== id))
  await focusUploader()
}
</script>

<template>
  <div class="survey-attachments">
    <gcds-file-uploader v-if="!readonly" :id="hostId" :key="uploaderKey" :uploader-id="uploaderId" :name="uploaderId" :hint="t('Simulated attachments. Only file names, sizes and types are saved in this browser. Files are not uploaded or retained. Do not select sensitive documents.', 'Pièces jointes simulées. Seuls les noms, tailles et types sont enregistrés dans ce navigateur. Les fichiers ne sont ni téléversés ni conservés. Ne sélectionnez aucun document sensible.')" :lang="locale" :label="t('Select files to simulate an attachment', 'Sélectionnez des fichiers pour simuler une pièce jointe')" multiple @gcdsInput="select" />
    <p v-if="!modelValue.length">{{ t('No documents attached.', 'Aucun document joint.') }}</p>
    <ul v-else><li v-for="file in modelValue" :key="file.id"><span>{{ file.name }} · {{ file.size }} {{ t('bytes', 'octets') }}</span> <gcds-button v-if="!readonly" type="button" button-role="secondary" size="small" @click="remove(file.id)">{{ t('Remove', 'Retirer') }} {{ file.name }}</gcds-button></li></ul>
  </div>
</template>

<style scoped>
.survey-attachments{border-top:1px solid #b8bfc5;margin-top:2rem;padding-top:1rem}.survey-attachments p{max-width:72ch}.survey-attachments label{display:block;font-weight:700;margin-bottom:.5rem}.survey-attachments input{font:inherit;max-width:100%}.survey-attachments input:focus-visible{outline:3px solid #0535d2;outline-offset:4px}.survey-attachments li{margin:.75rem 0;overflow-wrap:anywhere}.survey-attachments li span{margin-right:1rem}
</style>

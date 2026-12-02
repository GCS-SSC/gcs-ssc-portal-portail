<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import type { DefinitionIssue, FinancialConfig, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { FormEditor } from '@gcs-ssc-portal-portail/forms/components'
import { financialSourceFor } from '../../data/forms'
import { createFinancialConfig } from '../../domain/forms'
import DesignerSettings from './DesignerSettings.vue'

const props = defineProps<{ agencyId: string; definition: SurveyDefinition; nextQuestionSequence: number; issues: DefinitionIssue[]; canPublish: boolean; production?: { financial?: FinancialConfig; reference?: string; saving: boolean } }>()
const emit = defineEmits<{
  'update:definition': [definition: SurveyDefinition]
  'update:nextQuestionSequence': [sequence: number]
  save: []
  publish: [event: Event]
  preview: []
}>()
const { locale } = useLocale()
const editor = useTemplateRef('editor')
const source = computed(() => props.production ? props.production.financial : configureBudget({ scope: 'all', cadence: 'monthly', balanceEnforcement: 'mandatory' }))
const configureBudget = (options: Omit<Parameters<typeof createFinancialConfig>[0], 'agencyId'>) =>
  createFinancialConfig({ ...options, agencyId: props.agencyId })
const makeQuestionId = () => `q_${crypto.randomUUID()}`
defineExpose({ focusErrors: () => editor.value?.focusErrors() })
</script>

<template>
  <FormEditor ref="editor" :locale="locale" :definition="definition" :next-question-sequence="nextQuestionSequence"
    :issues="issues" :financial="source" :financial-reference="production ? production.reference : financialSourceFor(agencyId).reference"
    :configure-budget="production ? undefined : configureBudget" :make-question-id="production ? makeQuestionId : undefined"
    :publish="production ? undefined : { enabled: canPublish }" :saving="production?.saving"
    @update:definition="emit('update:definition', $event)" @update:next-question-sequence="emit('update:nextQuestionSequence', $event)"
    @save="emit('save')" @preview="emit('preview')" @publish="emit('publish', $event)">
    <template #settings>
      <DesignerSettings :definition="definition" :locale="locale" @update:definition="emit('update:definition', $event)" />
    </template>
  </FormEditor>
</template>

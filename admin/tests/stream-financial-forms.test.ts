import { expect, test } from 'bun:test'
import { validateSurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import { streamFinancialForms } from '../server/domain/stream-financial-forms'
import type { FinancialField } from '../server/domain/publication'

const title = { en: 'Details', fr: 'Détails' }
function field(id: string, order: number, sectionId: string, beforeEntity: boolean): FinancialField {
  return {
    target: 'claim', title, nativeDefinition: { id },
    definition: { fieldId: id, kind: 'text', presentation: 'single_line', required: true, multiple: false,
      order, discriminator: false, minimum: null, maximum: null, decimalPlaces: null,
      section: { id: sectionId, title, order: Number(sectionId), beforeEntity }, structure: null, options: [],
    },
  }
}

test('orders GCS sections and fields and validates the generated required questions', () => {
  const generated = streamFinancialForms([
    field('7', 20, '2', false), field('8', 5, '1', true), field('9', 10, '2', false),
  ], 3, 'CAD')
  expect(generated.map(({ beforeAmounts, form }) => [beforeAmounts, form.formId, form.definition.questions.map(q => q.id)]))
    .toEqual([[true, 'gcs-section-1', ['gcs-field-8']], [false, 'gcs-section-2', ['gcs-field-9', 'gcs-field-7']]])
  const definition = generated[0]!.form.definition
  expect(validateSurveyAnswers(definition, {}, 'submit').errors).toHaveProperty('gcs-field-8')
  expect(validateSurveyAnswers(definition, { 'gcs-field-8': 'Complete' }, 'submit').errors).toEqual({})
})

test('publishes repeat children under their source in the original field order', () => {
  const repeated = field('8', 0, '1', true)
  repeated.definition.kind = 'repeating'
  repeated.definition.structure = { kind: 'repeating', maxRows: 3, fields: [
    { id: 'email', labelEn: 'Email', labelFr: 'Courriel', kind: 'email', required: true },
  ] }
  const definition = streamFinancialForms([repeated, field('9', 5, '1', true)], 3, 'CAD')[0]!.form.definition
  const result = validateSurveyAnswers(definition, {
    'gcs-field-8': '[{"id":"r_contact","value":""}]',
    'gcs-field-9': 'Complete',
  }, 'submit')
  expect(result.errors).toHaveProperty('gcs-field-8-child-0@r_contact')
})

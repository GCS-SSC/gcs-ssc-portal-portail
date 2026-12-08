import { expect, test } from 'bun:test'
import { designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import type { FinancialField } from '../server/domain/publication'
import { streamFinancialAnswers } from '../server/domain/stream-financial-answers'

const title = { en: 'Activity', fr: 'Activité' }

function field(fieldId: string, kind: FinancialField['definition']['kind'], structure: FinancialField['definition']['structure']): FinancialField {
  return {
    target: 'forecast', title, nativeDefinition: { id: fieldId },
    definition: { fieldId, kind, presentation: 'single_line', required: false, multiple: false,
      order: Number(fieldId), discriminator: false, minimum: null, maximum: null, decimalPlaces: null,
      section: null, structure, options: [{ id: '41', title, category: { en: null, fr: null } }],
    },
  }
}

test('maps the pinned IDs and preserves table and repeat rows in the financial receipt', () => {
  const fields = [
    field('12', 'relational', null),
    field('13', 'table', { kind: 'table', maxRows: 5, totals: 'both', columns: [
      { id: 'cost', labelEn: 'Cost', labelFr: 'Coût', kind: 'number', required: true },
    ] }),
    field('14', 'repeating', { kind: 'repeating', maxRows: 5, fields: [
      { id: 'hours', labelEn: 'Hours', labelFr: 'Heures', kind: 'number', required: true },
    ] }),
    field('15', 'text', null),
  ]
  const definition = designerSurveySchema.parse({
    schemaVersion: 6, title,
    questions: [
      { id: 'gcs-field-12', type: 'select', label: title, required: false, options: [{ value: 'option-41', label: title }] },
      { id: 'gcs-field-13', type: 'table', label: title, required: false, maxRows: 5,
        columns: [{ id: 'cell-cost', label: title, type: 'number', required: true }] },
      { id: 'gcs-field-14', type: 'repeat', label: title, required: false, maxItems: 5 },
      { id: 'gcs-field-14-child-0', type: 'number', label: title, required: true },
      { id: 'gcs-field-15', type: 'text', label: title, required: false },
    ],
    pages: [{
      id: 'details', title, questionIds: ['gcs-field-12', 'gcs-field-13', 'gcs-field-14', 'gcs-field-15'], branches: [],
      groups: [{ id: 'hours', title, repeatFor: 'gcs-field-14', questionIds: ['gcs-field-14-child-0'], groups: [] }],
    }],
  })
  expect(streamFinancialAnswers(fields, definition, {
    'gcs-field-12': 'option-41',
    'gcs-field-13': '{"unrecognized":"ignored"}',
    'gcs-field-14': '[{"id":"r_first","value":""}]',
    'gcs-field-14-child-0@r_first': '0',
  })).toEqual({ '12': ['41'], '14': { rows: [{ id: 'r_first', cells: { hours: 0 } }] } })
  expect(streamFinancialAnswers(fields, definition, {
    'gcs-field-13': '[{"id":"r_invoice","cells":{"cell-cost":"9.20"}}]',
  })).toEqual({ '13': { rows: [{ id: 'r_invoice', cells: { cost: '9.20' } }] } })
})

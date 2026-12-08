import { designerCurrencies, designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import type { AdvancedGroup, AdvancedQuestion, FieldRule } from '@gcs-ssc-portal-portail/forms'
import { z } from 'zod'
import type { FinancialField } from './publication'

const member = z.object({
  id: z.string(), labelEn: z.string(), labelFr: z.string(), required: z.boolean(),
})
const scalar = z.object({
  kind: z.enum(['text', 'number', 'currency', 'email', 'date', 'relational']),
  multiple: z.boolean().optional(), presentation: z.enum(['single_line', 'multiline', 'checkboxes']).optional(),
  options: z.array(z.object({ id: z.string(), labelEn: z.string(), labelFr: z.string() })).optional(),
  minimum: z.number().nullable().optional(), maximum: z.number().nullable().optional(),
  decimalPlaces: z.int().min(0).max(324).nullable().optional(),
})
const structure = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('table'), maxRows: z.int(), totals: z.enum(['none', 'rows', 'columns', 'both']),
    columns: z.array(member.extend({ kind: z.enum(['text', 'number', 'date']) })),
  }),
  z.object({ kind: z.literal('repeating'), maxRows: z.int(), fields: z.array(member.extend(scalar.shape)) }),
])
type Base = Pick<AdvancedQuestion, 'id' | 'label' | 'required'>

function scalarQuestion(base: Base, field: z.infer<typeof scalar>, currency: string): AdvancedQuestion {
  switch (field.kind) {
    case 'text':
      return { ...base, type: field.presentation === 'multiline' ? 'textarea' : 'text', maxLength: 5000 }
    case 'email': case 'date':
      return { ...base, type: field.kind }
    case 'currency': {
      const supported = z.enum(designerCurrencies).parse(currency)
      return { ...base, type: 'currency', currency: supported }
    }
    case 'relational': {
      const options = (field.options ?? []).map(option => ({
        value: `option-${option.id}`, label: { en: option.labelEn, fr: option.labelFr },
      }))
      return { ...base, type: field.multiple ? field.presentation === 'checkboxes' ? 'checkboxes' : 'multiselect' : 'select', options }
    }
    case 'number': {
      const rules: FieldRule[] = []
      if (typeof field.minimum === 'number') rules.push({ kind: 'compare', operator: 'greaterThanOrEqual', target: { kind: 'value', value: field.minimum.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 21 }) } })
      if (typeof field.maximum === 'number') rules.push({ kind: 'compare', operator: 'lessThanOrEqual', target: { kind: 'value', value: field.maximum.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 21 }) } })
      if (typeof field.decimalPlaces === 'number') {
        rules.push({ kind: 'precision', decimalPlaces: z.int().min(0).max(20).parse(field.decimalPlaces) })
      }
      return { ...base, type: 'number', ...(rules.length ? { rules } : {}) }
    }
  }
}

function fieldQuestions(field: FinancialField, currency: string) {
  const value = field.definition
  const base = { id: `gcs-field-${value.fieldId}`, label: field.title, required: value.required }
  if (value.kind === 'table' || value.kind === 'repeating') {
    const shape = structure.parse(value.structure)
    if (shape.kind === 'table') {
      const table: AdvancedQuestion = { ...base, type: 'table', maxRows: shape.maxRows, totals: shape.totals,
        columns: shape.columns.map(column => ({
          id: `cell-${column.id}`, label: { en: column.labelEn, fr: column.labelFr }, type: column.kind, required: column.required,
        })) }
      return { top: table, children: [] }
    }
    const top: AdvancedQuestion = { ...base, type: 'repeat', maxItems: shape.maxRows }
    return { top, children: shape.fields.map((child, index) => scalarQuestion({
      id: `${base.id}-child-${index}`, label: { en: child.labelEn, fr: child.labelFr }, required: child.required,
    }, child, currency)) }
  }
  return { top: scalarQuestion(base, {
    ...value, kind: value.kind, options: value.options.map(({ id, title }) => ({ id, labelEn: title.en, labelFr: title.fr })),
  }, currency), children: [] }
}

export function streamFinancialForms(fields: readonly FinancialField[], revision: number, currency: string) {
  const grouped = new Map<string, FinancialField[]>()
  const sorted = [...fields].sort((left, right) => (left.definition.section?.order ?? Infinity) - (right.definition.section?.order ?? Infinity)
    || (left.definition.section?.id ?? '').localeCompare(right.definition.section?.id ?? '', 'en', { numeric: true })
    || left.definition.order - right.definition.order
    || left.definition.fieldId.localeCompare(right.definition.fieldId, 'en', { numeric: true }))
  for (const field of sorted) {
    const key = field.definition.section?.id ?? 'additional'
    const entries = grouped.get(key) ?? []
    entries.push(field)
    grouped.set(key, entries)
  }
  return [...grouped].map(([sectionId, streamFields]) => {
    const section = streamFields[0]?.definition.section
    const title = section?.title ?? { en: 'Additional information', fr: 'Renseignements supplémentaires' }
    const formId = `gcs-section-${sectionId}`
    const groups: AdvancedGroup[] = []
    const questions: AdvancedQuestion[] = []
    for (const field of streamFields) {
      const { top, children } = fieldQuestions(field, currency)
      questions.push(top, ...children)
      groups.push({
        id: `${top.id}-field`, title: top.label, questionIds: [top.id],
        groups: children.length ? [{
          id: `${top.id}-rows`, title: top.label, repeatFor: top.id, questionIds: children.map(child => child.id), groups: [],
        }] : [],
      })
    }
    return { beforeAmounts: section?.beforeEntity ?? false, form: {
      formId, revision, streamFields,
      definition: designerSurveySchema.parse({
        schemaVersion: 6, title, questions,
        pages: [{ id: formId, title, questionIds: [], groups, branches: [] }],
      }),
    } }
  })
}

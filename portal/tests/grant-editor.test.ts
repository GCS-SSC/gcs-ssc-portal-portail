import { expect, test } from 'bun:test'
import { ref } from 'vue'
import { emptyBudgetConfig, emptyActivityConfig, readBudgetAnswer, readActivityAnswer } from '@gcs-ssc-portal-portail/forms'
import type { GrantQuestion } from '@gcs-ssc-portal-portail/forms'
import { useGrantElement } from '../../shared/forms/vendor/grant-editor'

function grantEditor(question: GrantQuestion) {
  const value = ref('')
  const disabled = ref(false)
  const locale = ref<'en' | 'fr'>('en')
  let sequence = 0
  const editor = useGrantElement({
    question, value, disabled, locale, showErrors: true, createId: () => 'r_' + ++sequence,
    onChange: next => { value.value = next },
  })
  return { editor, value, disabled, locale }
}
const label = { en: 'Access', fr: 'Accès' }

test('activity edits retain existing answers across languages, validate dates and respect row limits', () => {
  const { editor, value, locale, disabled } = grantEditor({ type: 'activities', required: true, config: {
    ...emptyActivityConfig(), maxRows: 1, outcomes: [{ id: 'access', label }], requireResponsibleParties: false,
  } })
  editor.add()
  editor.add()
  expect(editor.rows.value).toHaveLength(1)
  expect(editor.error(0, 'name.en')).toBe('required')
  editor.change('r_1', 'name.en', 'Workshop')
  editor.change('r_1', 'description.en', 'Teach')
  editor.change('r_1', 'expectedResults.en', 'Skills')
  editor.change('r_1', 'startDate', '2028-03-10')
  editor.change('r_1', 'endDate', '2028-03-09')
  expect(editor.error(0, 'endDate')).toBe('range')
  editor.change('r_1', 'endDate', '2028-03-11')
  editor.choose('r_1', 'outcomeIds', ['access'])
  expect(editor.issues.value).toEqual([])
  locale.value = 'fr'
  const row = readActivityAnswer(value.value)?.rows[0]
  if (!row) throw new Error('Missing activity')
  expect(editor.fields(row)[0]).toMatchObject({ path: 'name.en', value: 'Workshop' })
  disabled.value = true
  editor.remove('r_1')
  expect(editor.rows.value).toHaveLength(1)
  disabled.value = false
  editor.remove('r_1')
  expect(editor.issues.value).toEqual([{ path: '', code: 'required' }])
})

test('budget rows recalculate funding, recover invalid amounts and preserve manual values during correction', () => {
  const { editor, value } = grantEditor({ type: 'budget', required: true, config: {
    ...emptyBudgetConfig(), fiscalYears: [{ id: 'year', label }], categories: [{ id: 'items', label }, { id: 'fees', label }],
    costItems: [
      { id: 'bus', label, categoryId: 'items', calculation: { mode: 'manual', percentage: null, sourceCategoryId: null, allowOverride: false } },
      { id: 'fee', label, categoryId: 'fees', calculation: { mode: 'category', percentage: 10, sourceCategoryId: 'items', allowOverride: false } },
    ],
    fundingTypes: [{ id: 'local', label, stacking: true, costSharing: false }],
    fundingSubtypes: [{ id: 'town', label, typeId: 'local' }],
  } })
  for (const [id, item, total] of [['r_1', 'bus', '125.25'], ['r_2', 'fee', '10']] as const) {
    editor.add()
    editor.change(id, 'costItemId', item)
    editor.change(id, 'totalCost', total)
    editor.change(id, 'description', 'Bus')
    editor.change(id, 'subsection', 'Transport')
  }
  editor.change('r_1', 'programFunding', '100')
  editor.change('r_2', 'programFunding', '999')
  expect(readBudgetAnswer(value.value)?.rows[1]?.programFunding).toBe('10.00')
  editor.addFunding('r_1')
  editor.changeFunding('r_1', 'r_3', 'subtypeId', 'town')
  editor.changeFunding('r_1', 'r_3', 'amount', '26')
  expect(editor.error(0, 'totalCost')).toBe('coverage')
  editor.changeFunding('r_1', 'r_3', 'amount', '25.25')
  expect(editor.issues.value).toEqual([])
  expect(editor.totals.value[0]).toMatchObject({ totalCost: '135.25', programFunding: '110.00', stacking: '25.25', gap: '0.00' })
  editor.change('r_1', 'programFunding', 'invalid-cad:1..2')
  expect(editor.error(0, 'programFunding')).toBe('money')
  expect(editor.totals.value).toEqual([])
  editor.change('r_1', 'programFunding', '90')
  editor.removeFunding('r_1', 'r_3')
  expect(editor.totals.value[0]).toMatchObject({ programFunding: '99.00', otherFunding: '0.00', gap: '36.25' })
})

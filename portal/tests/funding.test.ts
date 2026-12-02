import { describe, expect, test } from 'bun:test'
import { fundingForm, opportunities } from '../app/fixtures/funding'
import { canonicalCurrencyInput, displayCurrencyInput, invalidCurrencyInput } from '@gcs-ssc-portal-portail/forms/money'
import { surveySchema, validateAnswers } from '@gcs-ssc-portal-portail/forms'

describe('funding form definitions', () => {
  test('each seeded opportunity resolves to a serializable schema-v6 application', () => {
    for (const item of opportunities) {
      const definition = fundingForm(item.id)
      expect(surveySchema.safeParse(JSON.parse(JSON.stringify(definition))).success).toBe(true)
      expect(validateAnswers(definition, {})).toMatchObject({ projectName: 'required', requestedAmount: 'required' })
      expect(validateAnswers(definition, { projectName: 'Learning workshops', projectSummary: 'Fictional learner workshops.', requestedAmount: '12000' })).toEqual({})
    }
  })

  test('the requested amount interprets separators using the selected language', () => {
    const definition = fundingForm('401')
    expect(definition.questions.some(question => question.id === 'fundingSummary')).toBe(false)
    expect(canonicalCurrencyInput('25,25256', 'en')).toBe('2525256')
    expect(canonicalCurrencyInput('25,25256', 'fr')).toBe('25.25')
    expect(canonicalCurrencyInput('34,553.43', 'en')).toBe('34553.43')
    expect(canonicalCurrencyInput('34\u202f553,43 $', 'fr')).toBe('34553.43')
    expect(canonicalCurrencyInput('1,999', 'fr')).toBe('2')
    expect(displayCurrencyInput('2525256', 'en')).toBe('$2,525,256')
    expect(displayCurrencyInput('25.25', 'fr')).toBe('25,25\u00a0$')
    for (const input of ['25.25256', '25.25', '23,586,55.33']) {
      const stored = canonicalCurrencyInput(input, 'fr')
      expect(invalidCurrencyInput(stored)).toBe(true)
      expect(displayCurrencyInput(stored, 'fr')).toBe(input)
      expect(validateAnswers(definition, { requestedAmount: stored })).toMatchObject({ requestedAmount: 'number' })
    }
    expect(invalidCurrencyInput(canonicalCurrencyInput('23,586,55.33', 'en'))).toBe(true)
  })
})

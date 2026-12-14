import { expect, test } from 'bun:test'
import { questionSchema, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import { currencyInputError, presentFinancialMessage, presentOrdinaryMessage, selectedChoiceLabels } from '../../shared/forms/respondent-presentation'

const base = { id: 'q_1', required: true, label: { en: 'Question', fr: 'Question' } }

for (const type of ['text', 'textarea'] as const) {
  test(`${type} shows word and character limits in the selected language`, () => {
    const question = questionSchema.parse({ ...base, type, wordLimit: 2 })
    expect(presentOrdinaryMessage({ code: 'length', question, locale: 'fr' })).toContain('2 mots')
    const singular = questionSchema.parse({ ...base, type, wordLimit: 1 })
    expect(presentOrdinaryMessage({ code: 'length', question: singular, locale: 'en' })).toBe('Use no more than 1 word.')
    const short = questionSchema.parse({ ...base, type, maxLength: 3 })
    expect(presentOrdinaryMessage({ code: 'length', question: short, locale: 'en' })).toContain('3 characters')
    expect(presentOrdinaryMessage({ code: 'length', question: short, locale: 'fr' })).toContain('3 caractères')
  })
}

test('shows selected labels in definition order and distinguishes unavailable choices', () => {
  const options = yesNoOptions()
  expect(selectedChoiceLabels({ ...base, type: 'checkboxes', options }, '["no","yes"]', 'fr')).toBe('Oui, Non')
  const question = questionSchema.parse({ ...base, type: 'select', options })
  expect(presentOrdinaryMessage({ code: 'choice', question, locale: 'fr' })).toBe('Choisissez une option proposée.')
  expect(presentOrdinaryMessage({ code: 'choice', question, locale: 'en' })).toBe('Choose an available option.')
  expect(presentOrdinaryMessage({ code: 'required', question, locale: 'en' })).toBe('Complete this answer.')
})

test('localizes currency examples and financial limits', () => {
  expect(currencyInputError('en')).toContain('$1,234.56')
  expect(currencyInputError('fr')).toContain('1\u00a0234,56')
  const issue = { path: 'rows.0.amount', code: 'overAgreement', limit: '42.25' } as const
  expect(presentFinancialMessage({ issue, locale: 'fr', currency: 'EUR' })).toContain('42,25 EUR')
  expect(presentFinancialMessage({ issue: { path: 'date', code: 'date' }, locale: 'fr', currency: 'CAD' })).toBe('Saisissez une date valide.')
})

import { describe, expect, test } from 'bun:test'
import { activity, communityAccess, financialForm, sourceConfig } from './fixtures/forms'
import {
  addFormField, createFormDefinition, fieldKinds, moveFormField, removeFormField, validateDefinition,
  centsText, emptyClaimAnswer, emptyForecastAnswer, financialAdvisories, financialAnswerCents, financialIssues,
  financialMessage, financialPeriods, fieldRuleErrors, moneyCents, parseList, readClaimAnswer, resolveAdvancedSurvey, resolveSurvey, validateAnswers, validateSurveyAnswers,
} from '@gcs-ssc-portal-portail/forms'
import type { FinancialIssue, FinancialQuestion, SurveyAnswers, SurveyDefinition, SurveyQuestion } from '@gcs-ssc-portal-portail/forms'
import { financialDisplayMessage, previewRuleMessages, repeatEntryOrdinal } from '../../shared/forms/preview-presentation'

const forecast = (cadence: 'monthly' | 'quarterly', required = true): FinancialQuestion => ({
  type: 'forecast', required, config: sourceConfig(cadence),
})
const claim = (required = true): FinancialQuestion => ({
  type: 'claim', required, config: sourceConfig('monthly'),
})
function populatedForecast(question: FinancialQuestion, amount: string) {
  const answer = emptyForecastAnswer(question.config)
  answer.rows.forEach(row => { row.amounts = row.amounts.map(() => amount) })
  return answer
}

const normalizedSpaces = (message: string) => message.replace(/[\u00a0\u202f]/g, ' ')

describe('financial message presentation', () => {
  test('balance messages localize the configured currency without changing canonical issues', () => {
    const agreement = Object.freeze({ path: 'rows.0.amount', code: 'overAgreement', limit: '1234.50' } satisfies FinancialIssue)
    const subsection = Object.freeze({ path: 'rows.0.amount', code: 'overSubsection', limit: '1234.50' } satisfies FinancialIssue)
    expect(normalizedSpaces(financialDisplayMessage({ issue: agreement, currency: 'USD', locale: 'en' })))
      .toBe('The entered total cannot exceed the available balance: USD 1,234.50.')
    expect(normalizedSpaces(financialDisplayMessage({ issue: subsection, currency: 'EUR', locale: 'fr' })))
      .toBe('Le total de cette sous-section ne peut pas dépasser son solde : 1 234,50 EUR.')
    expect(agreement.limit).toBe('1234.50')
    expect(subsection.limit).toBe('1234.50')
    expect(financialMessage(agreement, 'fr')).toContain('1234.50')
  })

  test('currency display preserves exact hundredths beyond Number precision and below zero', () => {
    const large = { path: '', code: 'overAgreement', limit: '9007199254740993.25' } satisfies FinancialIssue
    expect(normalizedSpaces(financialDisplayMessage({ issue: large, currency: 'GBP' })))
      .toContain('GBP 9,007,199,254,740,993.25')
    expect(normalizedSpaces(financialDisplayMessage({ issue: large, currency: 'GBP', locale: 'fr' })))
      .toContain('9 007 199 254 740 993,25 GBP')
    const negative = { path: '', code: 'overAgreement', limit: '-0.25' } satisfies FinancialIssue
    expect(normalizedSpaces(financialDisplayMessage({ issue: negative, currency: 'USD' }))).toContain('-USD 0.25')
  })

  test('non-balance messages keep canonical language defaults', () => {
    const issue = { path: 'rows.0.amount', code: 'money' } satisfies FinancialIssue
    expect(financialDisplayMessage({ issue, currency: 'EUR' })).toBe(financialMessage(issue))
    expect(financialDisplayMessage({ issue, currency: 'USD', locale: 'fr' })).toBe(financialMessage(issue, 'fr'))
  })

  test('full-preview detail messages use each field currency without changing answers or definitions', () => {
    const definition = structuredClone(financialForm)
    const claimField = definition.questions.find(question => question.type === 'claim')
    const forecastField = definition.questions.find(question => question.type === 'forecast')
    if (!claimField || claimField.type !== 'claim' || !forecastField || forecastField.type !== 'forecast') throw new Error('Missing financial fields')
    claimField.config = { ...claimField.config, currency: 'USD', agreementValue: '1000.25', alreadyClaimed: '0.00' }
    forecastField.config = { ...forecastField.config, currency: 'EUR', agreementValue: '2000.50', alreadyClaimed: '0.00' }
    const category = claimField.config.categories[0]
    const subsection = category?.subsections[0]
    if (!category || !subsection) throw new Error('Missing budget combination')
    const claimAnswer = emptyClaimAnswer()
    claimAnswer.rows.push({ id: 'r_display', categoryId: category.id, subsectionId: subsection.id, description: 'Fictional expense', amount: '1001,25' })
    const answers: SurveyAnswers = {
      [claimField.id]: JSON.stringify(claimAnswer),
      [forecastField.id]: JSON.stringify(populatedForecast(forecastField, '600.00')),
    }
    const before = JSON.stringify({ definition, answers })
    const french = previewRuleMessages({ definition, answers, locale: 'fr' })
    const english = previewRuleMessages({ definition, answers })
    expect(normalizedSpaces(french[claimField.id] ?? '')).toContain('1 000,25 USD')
    expect(normalizedSpaces(french[forecastField.id] ?? '')).toContain('2 000,50 EUR')
    expect(normalizedSpaces(english[claimField.id] ?? '')).toContain('USD 1,000.25')
    expect(normalizedSpaces(english[forecastField.id] ?? '')).toContain('EUR 2,000.50')
    expect(fieldRuleErrors(definition, answers, 'submit', 'fr')[claimField.id]).toContain('1000.25')
    expect(fieldRuleErrors(definition, answers, 'submit', 'fr')[forecastField.id]).toContain('2000.50')
    expect(financialIssues(claimField, answers[claimField.id] ?? '')[0]).toEqual({ path: 'rows.0.amount', code: 'overAgreement', limit: '1000.25' })
    expect(JSON.stringify({ definition, answers })).toBe(before)
  })
})

describe('form definition boundaries', () => {
  test('every supported field can be added without reusing an existing question ID', () => {
    for (const type of fieldKinds) {
      const added = addFormField({
        definition: createFormDefinition(), type, nextQuestionSequence: 1,
        financialConfig: sourceConfig('monthly'),
      })
      expect(added.questionId).toBe('q_2')
      expect(added.definition.questions.find(question => question.id === added.questionId)?.type).toBe(type)
      expect(validateDefinition(added.definition).kind).toBe('valid')
    }
  })

  test('source validation detects changes to agreement and subsection balances', () => {
    const source = sourceConfig('monthly')
    expect(validateDefinition(financialForm, source).kind).toBe('valid')
    expect(validateDefinition(financialForm, { ...source, agreementValue: '999999.99' }).kind).toBe('invalid')
    const subsection = source.categories[0]?.subsections[0]
    if (!subsection) throw new Error('Missing budget subsection')
    subsection.alreadyClaimed = '0.00'
    expect(validateDefinition(financialForm, source).kind).toBe('invalid')
    expect(validateDefinition(financialForm).kind).toBe('valid')
  })

  test('validation requires bilingual labels and ready financial configuration', () => {
    const working = structuredClone(activity)
    working.title.fr = ''
    expect(validateDefinition(working).kind).toBe('invalid')
    const financial = structuredClone(financialForm)
    const question = financial.questions.find(value => value.type === 'claim')
    if (!question || question.type !== 'claim') throw new Error('Missing Claim field')
    question.config.categories = []
    expect(validateDefinition(financial).kind).toBe('invalid')
  })

  test('definition validation rejects unknown or duplicated identities and backward conditions', () => {
    const definition = structuredClone(activity)
    const duplicate = definition.questions[0]
    if (!duplicate) throw new Error('Missing seed question')
    definition.questions.push(structuredClone(duplicate))
    expect(validateDefinition(definition).kind).toBe('invalid')
    const moved = moveFormField({ definition: activity, questionId: 'q_4', direction: 'up' })
    expect(validateDefinition(moved).kind).toBe('invalid')
    const unknown = structuredClone(activity)
    unknown.pages[0]?.questionIds.push('missing')
    expect(validateDefinition(unknown).kind).toBe('invalid')
  })

  test('the authoring domain supports multiple pages and rejects field types without editor support', () => {
    const definition = structuredClone(activity)
    definition.questions = definition.questions.map(question => question.id === 'q_1'
      ? { id: question.id, type: 'list', maxItems: 3, label: question.label, required: question.required } : question)
    expect(validateDefinition(definition).kind).toBe('invalid')
    const paged = structuredClone(activity)
    paged.pages.push({ id: 'extra', title: { en: 'Extra', fr: 'Autre' }, questionIds: [], groups: [], branches: [] })
    expect(validateDefinition(paged).kind).toBe('valid')
  })

  test('the authored fixture round-trips and routes eligibility and supporting documents', () => {
    const parsed = validateDefinition(JSON.parse(JSON.stringify(communityAccess)))
    if (parsed.kind !== 'valid') throw new Error('Fixture does not round-trip')
    const definition = parsed.definition
    expect(definition).toEqual(communityAccess)
    expect(definition.questions).not.toBe(communityAccess.questions)
    const exit = resolveAdvancedSurvey(definition, { q_1: 'no' })
    expect(exit.pages.map(page => page.id)).toEqual(['eligibility'])
    expect(exit.ending?.en).toContain('Canada')
    const withBudget = resolveAdvancedSurvey(definition, {
      q_1: 'yes', q_2: '6500', q_4: '["space"]', q_9: '[{"id":"r_1","value":""}]',
    })
    expect(withBudget.questionIds).toContain('q_7')
    expect(withBudget.questionIds).toContain('q_10@r_1')
    expect(resolveAdvancedSurvey(definition, { q_1: 'yes', q_2: '2500', q_4: '["space"]' }).questionIds).not.toContain('q_7')
  })

  test('nested conditions control visibility, exits and conditional validation with localized author messages', () => {
    const definition = structuredClone(communityAccess)
    const upload = definition.questions.find(question => question.id === 'q_7')
    const condition = upload?.visibleWhen
    const first = definition.pages[0]
    if (!upload || upload.type !== 'upload' || !condition || !first) throw new Error('Missing nested condition fixture')
    upload.required = false
    delete upload.visibleWhen
    upload.rules = [{ kind: 'required', when: condition, message: { en: 'Attach the detailed budget.', fr: 'Joignez le budget détaillé.' } }]
    first.branches = [{
      when: { match: 'all', conditions: [{ match: 'any', conditions: [{ questionId: 'q_1', operator: 'equals', value: 'no' }] }] },
      destination: { kind: 'end', message: { en: 'Ended', fr: 'Terminé' } },
    }]
    expect(validateDefinition(definition).kind).toBe('valid')
    expect(resolveAdvancedSurvey(definition, { q_1: 'no' }).ending?.en).toBe('Ended')
    const inPerson = { q_1: 'yes', q_2: '6500', q_4: '["digital"]', q_12: '["in_person"]', q_3: '2026-12-01' }
    expect(validateAnswers(definition, inPerson).q_7).toBe('required')
    expect(fieldRuleErrors(definition, inPerson).q_7).toBe('Attach the detailed budget.')
    expect(fieldRuleErrors(definition, inPerson, 'submit', 'fr').q_7).toBe('Joignez le budget détaillé.')
    expect(fieldRuleErrors(definition, inPerson).q_3).toContain('January 1, 2027')
    expect(fieldRuleErrors(definition, { ...inPerson, q_2: '2500' }).q_7).toBeUndefined()
    expect(fieldRuleErrors(definition, inPerson, 'draft').q_7).toBeUndefined()
    if (upload.rules[0]?.message) upload.rules[0].message.fr = ''
    expect(validateDefinition(definition).kind).toBe('invalid')
  })

  test('added fields retain identities through move, delete and another add', () => {
    const added = addFormField({ definition: activity, nextQuestionSequence: 7, type: 'text' })
    expect(added.questionId).toBe('q_7')
    const moved = moveFormField({ definition: added.definition, questionId: added.questionId, direction: 'up' })
    expect(moved.questions.some(question => question.id === added.questionId)).toBe(true)
    expect(activity.questions).toHaveLength(6)
    const removed = removeFormField({ definition: moved, questionId: added.questionId })
    if (removed.kind !== 'removed') throw new Error('Unreferenced field removal failed')
    const next = addFormField({ definition: removed.definition, nextQuestionSequence: added.nextQuestionSequence, type: 'textarea' })
    expect(next.questionId).toBe('q_8')
    expect(validateDefinition(next.definition).kind).toBe('valid')
  })

  test('the last field and a referenced source cannot be removed', () => {
    expect(removeFormField({ definition: activity, questionId: 'q_3' })).toEqual({ kind: 'referenced', questionIds: ['q_4'] })
    expect(removeFormField({ definition: createFormDefinition(), questionId: 'q_1' }).kind).toBe('lastField')
    expect(removeFormField({ definition: activity, questionId: 'q_6' }).kind).toBe('lastField')
  })

  test('repeat removal checks child dependencies before removing its whole subtree', () => {
    const definition = structuredClone(activity)
    const dependent: SurveyQuestion = { id: 'q_7', type: 'textarea', label: { en: 'Detail', fr: 'Détail' }, required: false, maxLength: 200,
      visibleWhen: { match: 'all', conditions: [{ questionId: 'q_6', operator: 'equals', value: 'yes' }] } }
    definition.questions.push(dependent)
    expect(removeFormField({ definition, questionId: 'q_5' })).toEqual({ kind: 'referenced', questionIds: ['q_7'] })
    const removed = removeFormField({ definition: activity, questionId: 'q_5' })
    if (removed.kind !== 'removed') throw new Error('Unreferenced repeat removal failed')
    expect(removed.definition.questions.map(question => question.id)).toEqual(['q_1', 'q_2', 'q_3', 'q_4'])
    expect(validateDefinition(removed.definition).kind).toBe('valid')
  })

})

describe('financial configuration and exact answers', () => {
  test('monthly and quarterly forecasts have exactly twelve and four configured periods', () => {
    expect(financialPeriods(forecast('monthly').config)).toHaveLength(12)
    expect(financialPeriods(forecast('quarterly').config)).toEqual(['2026-04', '2026-07', '2026-10', '2027-01'])
    expect(emptyForecastAnswer(forecast('monthly').config).rows[0]?.amounts).toHaveLength(12)
    expect(emptyForecastAnswer(forecast('quarterly').config).rows[0]?.amounts).toHaveLength(4)
    const { cadence, ...defaultConfig } = forecast('monthly').config
    expect(cadence).toBe('monthly')
    expect(financialPeriods(defaultConfig)).toHaveLength(12)
  })

  test('configuration cadence rejects a structurally valid wrong-period answer', () => {
    const monthly = forecast('monthly')
    const quarterly = forecast('quarterly')
    const wrong = populatedForecast(monthly, '0')
    expect(financialIssues(quarterly, JSON.stringify(wrong)).some(value => value.code === 'structure')).toBe(true)
    const right = populatedForecast(quarterly, '0')
    expect(financialIssues(quarterly, JSON.stringify(right))).toEqual([])
  })

  test('period and comma decimals use the same exact cents while canonical configuration stays dot-only', () => {
    expect(financialAnswerCents('10.25')).toBe(1025n)
    expect(financialAnswerCents('10,25')).toBe(1025n)
    expect(financialAnswerCents('0.10') + financialAnswerCents('0,20')).toBe(30n)
    expect(centsText(financialAnswerCents('0.10') + financialAnswerCents('0,20'))).toBe('0.30')
    expect(() => moneyCents('10,25')).toThrow()
    expect(() => financialAnswerCents('1,000')).toThrow()
    expect(() => financialAnswerCents('1.234')).toThrow()
  })

  test('blank, invalid and explicit zero remain separate financial answer states', () => {
    const question = forecast('quarterly')
    const blank = emptyForecastAnswer(question.config)
    const invalid = populatedForecast(question, 'not money')
    const zero = populatedForecast(question, '0')
    expect(() => financialAnswerCents('')).toThrow()
    expect(() => financialAnswerCents('not money')).toThrow()
    expect(financialAnswerCents('0')).toBe(0n)
    expect(financialIssues(question, JSON.stringify(blank)).some(value => value.code === 'required')).toBe(true)
    expect(financialIssues(question, JSON.stringify(invalid)).some(value => value.code === 'money')).toBe(true)
    expect(financialIssues(question, JSON.stringify(zero))).toEqual([])
    expect(blank.rows[0]?.amounts.every(value => value === '')).toBe(true)
  })

  test('claim answers retain raw decimal strings and require a description at submit', () => {
    const answer = emptyClaimAnswer()
    answer.rows.push({ id: 'r_cost1', categoryId: 'delivery', subsectionId: 'staff', description: 'Local cost', amount: '12,34' })
    expect(financialIssues(claim(), JSON.stringify(answer))).toEqual([])
    expect(readClaimAnswer(JSON.stringify(answer))?.rows[0]?.amount).toBe('12,34')
    const row = answer.rows[0]
    if (!row) throw new Error('Missing claim row')
    row.description = ''
    expect(financialIssues(claim(), JSON.stringify(answer)).some(value => value.path === 'rows.0.description' && value.code === 'required')).toBe(true)
  })

  test('mandatory limits block excess while advisory limits remain visible advisories', () => {
    const mandatory = claim()
    const answer = emptyClaimAnswer()
    answer.rows.push({ id: 'r_cost1', categoryId: 'delivery', subsectionId: 'staff', description: 'Cost', amount: '60000.01' })
    expect(financialIssues(mandatory, JSON.stringify(answer)).some(value => value.code === 'overSubsection')).toBe(true)
    const advisory: FinancialQuestion = { ...mandatory, config: { ...mandatory.config, balanceEnforcement: 'advisory' } }
    expect(financialIssues(advisory, JSON.stringify(answer))).toEqual([])
    expect(financialAdvisories(advisory, JSON.stringify(answer)).some(value => value.code === 'overSubsection')).toBe(true)
    expect(financialAdvisories(mandatory, JSON.stringify(answer))).toEqual([])
    const definition = structuredClone(financialForm)
    const field = definition.questions.find(question => question.type === 'claim')
    if (!field || field.type !== 'claim') throw new Error('Missing Claim field')
    field.config = { ...field.config, currency: 'USD', balanceEnforcement: 'advisory' }
    const answers: SurveyAnswers = { q_1: 'Fictional progress', [field.id]: JSON.stringify(answer) }
    const before = JSON.stringify({ definition, answers })
    expect(validateAnswers(definition, answers)).toEqual({})
    expect(previewRuleMessages({ definition, answers, locale: 'fr' })[field.id]).toBeUndefined()
    const advisories = financialAdvisories(field, answers[field.id] ?? '')
    expect(advisories.map(issue => normalizedSpaces(financialDisplayMessage({ issue, currency: field.config.currency, locale: 'en' }))))
      .toContain('The combined subsection amount cannot exceed its remaining amount: USD 60,000.00.')
    expect(advisories.map(issue => normalizedSpaces(financialDisplayMessage({ issue, currency: field.config.currency, locale: 'fr' }))))
      .toContain('Le total de cette sous-section ne peut pas dépasser son solde : 60 000,00 USD.')
    expect(advisories.some(issue => 'limit' in issue && issue.limit === '60000.00')).toBe(true)
    expect(JSON.stringify({ definition, answers })).toBe(before)
  })
})

describe('preview route and repetition', () => {
  test('repeat labels follow current order while instance keys and retained answers stay stable', () => {
    const definition = activity
    const answers: SurveyAnswers = {
      q_5: JSON.stringify([{ id: 'r_2', value: '' }, { id: 'r_3', value: '' }]),
      'q_6@r_2': 'Fictional Sam',
      'q_6@r_3': 'Fictional Jo',
    }
    const before = JSON.stringify(answers)
    expect(repeatEntryOrdinal({ definition, answers, key: 'q_6@r_2' })).toBe(1)
    expect(repeatEntryOrdinal({ definition, answers, key: 'q_6@r_3' })).toBe(2)
    expect(repeatEntryOrdinal({ definition, answers, key: 'q_6@r_missing' })).toBeUndefined()
    expect(resolveSurvey(definition, answers).questionIds).toContain('q_6@r_2')
    expect(resolveSurvey(definition, answers).questionIds).toContain('q_6@r_3')
    expect(JSON.stringify(answers)).toBe(before)
  })

  test('repeat ordinals belong to the matching group when independent groups reuse row IDs', () => {
    const added = addFormField({ definition: activity, nextQuestionSequence: 7, type: 'repeat' })
    const group = added.definition.pages[0]?.groups.find(item => item.repeatFor === added.questionId)
    const childId = group?.questionIds[0]
    if (!childId) throw new Error('Missing independent repeat child')
    const answers: SurveyAnswers = {
      q_5: JSON.stringify([{ id: 'r_2', value: '' }, { id: 'r_3', value: '' }]),
      [added.questionId]: JSON.stringify([{ id: 'r_3', value: '' }]),
    }
    expect(repeatEntryOrdinal({ definition: added.definition, answers, key: 'q_6@r_3' })).toBe(2)
    expect(repeatEntryOrdinal({ definition: added.definition, answers, key: `${childId}@r_3` })).toBe(1)
    expect(repeatEntryOrdinal({ definition: added.definition, answers, key: 'q_1' })).toBeUndefined()
  })

  test('hidden conditional required fields are pruned from validation and retained answers', () => {
    const definition = activity
    const answers = { q_1: 'Project', q_2: 'Progress', q_3: 'no', q_4: 'Old hidden text' }
    const resolved = resolveSurvey(definition, answers)
    expect(resolved.questionIds).not.toContain('q_4')
    expect(validateAnswers(definition, answers)).toEqual({})
    expect(validateSurveyAnswers(definition, answers).answers).not.toHaveProperty('q_4')
  })

  test('repeated answers keep separate stable keys and validation destinations', () => {
    const definition = activity
    const answers = { q_1: 'Project', q_2: 'Progress', q_3: 'no',
      q_5: JSON.stringify([{ id: 'r_contactA', value: '' }, { id: 'r_contactB', value: '' }]),
      'q_6@r_contactA': 'Alex', 'q_6@r_contactB': '' }
    expect(resolveSurvey(definition, answers).questionIds).toEqual(['q_1', 'q_2', 'q_3', 'q_5', 'q_6@r_contactA', 'q_6@r_contactB'])
    expect(validateAnswers(definition, answers)).toEqual({ 'q_6@r_contactB': 'required' })
    expect(parseList(JSON.stringify([{ id: 'r_same', value: '' }, { id: 'r_same', value: '' }]))).toEqual([])
    expect(parseList('{broken')).toEqual([])
  })

  test('financial fields cannot be placed inside repeated scope', () => {
    const added = addFormField({ definition: financialForm, nextQuestionSequence: 4, type: 'repeat' })
    const definition: SurveyDefinition = added.definition
    const page = definition.pages[0]
    const group = page?.groups[0]
    if (!page || !group) throw new Error('Missing repeating group')
    page.questionIds = page.questionIds.filter(id => id !== 'q_2')
    group.questionIds.push('q_2')
    expect(validateDefinition(definition).kind).toBe('invalid')
  })
})

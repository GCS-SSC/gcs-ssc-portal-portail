import { describe, expect, test } from 'bun:test'
import {
  addFormField, createFinancialConfig, createFormSection, createFormsState, createLocalForm, moveFormField,
  parseFormsState, publishFormRevision, removeFormField, saveFormDraft, validateDefinition,
} from '../app/domain/forms'
import { extensionFormOpportunityId, extensionFormSection, financialSource, manualFormSection } from '../app/data/forms'
import {
  centsText, emptyClaimAnswer, emptyForecastAnswer, financialAdvisories, financialAnswerCents, financialIssues,
  financialMessage, financialPeriods, fieldRuleErrors, moneyCents, parseList, readClaimAnswer, resolveAdvancedSurvey, resolveSurvey, validateAnswers, validateSurveyAnswers,
} from '../app/survey'
import type { FinancialIssue, FinancialQuestion, SurveyAnswers, SurveyDefinition, SurveyQuestion } from '../app/survey'
import type { FormRecord } from '../app/domain/forms'
import { extensionFundingRecords, manualFundingRecords } from '../app/data/agencyFunding'
import { financialDisplayMessage, previewRuleMessages, repeatEntryOrdinal } from '../app/survey/presentation'

const at = '2026-11-11T13:00:00.000Z'
const firstRecord = (): FormRecord => {
  const record = createFormsState().forms[0]
  if (!record) throw new Error('Missing seed form')
  return record
}
const financialRecord = (): FormRecord => {
  const record = createFormsState().forms[1]
  if (!record) throw new Error('Missing financial seed form')
  return record
}
const forecast = (cadence: 'monthly' | 'quarterly', required = true): FinancialQuestion => ({
  type: 'forecast', required, config: createFinancialConfig({ scope: 'staff', cadence, balanceEnforcement: 'mandatory' }),
})
const claim = (required = true): FinancialQuestion => ({
  type: 'claim', required, config: createFinancialConfig({ scope: 'staff', cadence: 'monthly', balanceEnforcement: 'mandatory' }),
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

  test('full-preview detail messages use each field currency without changing answers or snapshots', () => {
    const record = financialRecord()
    const definition = structuredClone(record.draft.definition)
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
      [forecastField.id]: JSON.stringify(populatedForecast(forecastField, '300.00')),
    }
    const before = JSON.stringify({ definition, answers, published: record.published })
    const french = previewRuleMessages({ definition, answers, locale: 'fr' })
    const english = previewRuleMessages({ definition, answers })
    expect(normalizedSpaces(french[claimField.id] ?? '')).toContain('1 000,25 USD')
    expect(normalizedSpaces(french[forecastField.id] ?? '')).toContain('2 000,50 EUR')
    expect(normalizedSpaces(english[claimField.id] ?? '')).toContain('USD 1,000.25')
    expect(normalizedSpaces(english[forecastField.id] ?? '')).toContain('EUR 2,000.50')
    expect(fieldRuleErrors(definition, answers, 'submit', 'fr')[claimField.id]).toContain('1000.25')
    expect(fieldRuleErrors(definition, answers, 'submit', 'fr')[forecastField.id]).toContain('2000.50')
    expect(financialIssues(claimField, answers[claimField.id] ?? '')[0]).toEqual({ path: 'rows.0.amount', code: 'overAgreement', limit: '1000.25' })
    expect(JSON.stringify({ definition, answers, published: record.published })).toBe(before)
    expect(Object.isFrozen(record.published[0]?.definition)).toBe(true)
  })
})

describe('form definition boundaries', () => {
  test('seeds restore with immutable published snapshots and no form subject', () => {
    const state = createFormsState()
    expect(parseFormsState(JSON.parse(JSON.stringify(state))).kind).toBe('valid')
    expect(state.forms).toHaveLength(3)
    state.forms.forEach(record => {
      expect('subjectId' in record).toBe(false)
      expect('subjectId' in record.draft.definition).toBe(false)
      expect(Object.isFrozen(record.published[0]?.definition.questions)).toBe(true)
    })
  })

  test('save requires bilingual labels and ready financial configuration', () => {
    const record = firstRecord()
    const working = structuredClone(record.draft.definition)
    working.title.fr = ''
    const saved = saveFormDraft({ record, definition: working, nextQuestionSequence: record.nextQuestionSequence, at })
    expect(saved.kind).toBe('invalid')
    expect(record.draft.sequence).toBe(1)
    const financial = structuredClone(financialRecord().draft.definition)
    const question = financial.questions.find(value => value.type === 'claim')
    if (!question || question.type !== 'claim') throw new Error('Missing Claim field')
    question.config.categories = []
    expect(validateDefinition(financial).kind).toBe('invalid')
  })

  test('definition validation rejects unknown or duplicated identities and backward conditions', () => {
    const definition = structuredClone(firstRecord().draft.definition)
    const duplicate = definition.questions[0]
    if (!duplicate) throw new Error('Missing seed question')
    definition.questions.push(structuredClone(duplicate))
    expect(validateDefinition(definition).kind).toBe('invalid')
    const moved = moveFormField({ definition: firstRecord().draft.definition, questionId: 'q_4', direction: 'up' })
    expect(validateDefinition(moved).kind).toBe('invalid')
    const unknown = structuredClone(firstRecord().draft.definition)
    unknown.pages[0]?.questionIds.push('missing')
    expect(validateDefinition(unknown).kind).toBe('invalid')
  })

  test('the authoring domain supports multiple pages and rejects field types without editor support', () => {
    const definition = structuredClone(firstRecord().draft.definition)
    definition.questions = definition.questions.map(question => question.id === 'q_1'
      ? { id: question.id, type: 'number', label: question.label, required: question.required } : question)
    expect(validateDefinition(definition).kind).toBe('invalid')
    const paged = structuredClone(firstRecord().draft.definition)
    paged.pages.push({ id: 'extra', title: { en: 'Extra', fr: 'Autre' }, questionIds: [], groups: [], branches: [] })
    expect(validateDefinition(paged).kind).toBe('valid')
  })

  test('the authored fixture imports as a detached draft and routes eligibility and supporting documents', () => {
    const forms = createFormsState().forms
    const sample = forms.find(record => record.id === 'form-community-access')
    if (!sample) throw new Error('Missing designer fixture')
    const parsed = validateDefinition(JSON.parse(JSON.stringify(sample.draft.definition)))
    if (parsed.kind !== 'valid') throw new Error('Fixture does not round-trip')
    const imported = createLocalForm({ forms, at, imported: parsed.definition })
    expect(imported.id).not.toBe(sample.id)
    expect(imported.published).toEqual([])
    expect(imported.nextQuestionSequence).toBe(13)
    const definition = imported.draft.definition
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
    const sample = createFormsState().forms.find(record => record.id === 'form-community-access')
    if (!sample) throw new Error('Missing designer fixture')
    const definition = structuredClone(sample.draft.definition)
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

  test('corrupt restored records cannot replace source-backed financial values', () => {
    const state = structuredClone(createFormsState())
    const question = state.forms[1]?.draft.definition.questions.find(value => value.type === 'claim')
    if (!question || question.type !== 'claim') throw new Error('Missing Claim field')
    question.config.agreementValue = '999999.00'
    expect(parseFormsState(state).kind).toBe('invalid')
    expect(financialSource.agreementValue).toBe('125000.00')
  })
})

describe('draft and published revision identity', () => {
  test('saving detaches working edits and retains published history', () => {
    const record = firstRecord()
    const original = JSON.stringify(record.published)
    const working = structuredClone(record.draft.definition)
    working.title.en = 'Changed draft title'
    const saved = saveFormDraft({ record, definition: working, nextQuestionSequence: record.nextQuestionSequence, at })
    if (saved.kind !== 'saved') throw new Error('Valid draft did not save')
    working.title.en = 'Further unsaved edits'
    expect(saved.record.draft.definition.title.en).toBe('Changed draft title')
    expect(saved.record.draft.sequence).toBe(2)
    expect(record.draft.sequence).toBe(1)
    expect(JSON.stringify(saved.record.published)).toBe(original)
  })

  test('publish freezes detached definitions and appends the next ordered revision', () => {
    const record = firstRecord()
    const working = structuredClone(record.draft.definition)
    const published = publishFormRevision({ record, definition: working, nextQuestionSequence: record.nextQuestionSequence, at })
    if (published.kind !== 'published') throw new Error('Valid revision did not publish')
    working.questions.splice(0, 1)
    expect(published.revision.number).toBe(2)
    expect(published.record.published).toHaveLength(2)
    expect(published.revision.definition.questions).toHaveLength(6)
    expect(() => { published.revision.definition.title.en = 'Mutation' }).toThrow()
    expect(record.published).toHaveLength(1)
    expect(parseFormsState(published.record).kind).toBe('invalid')
    expect(parseFormsState({ version: 1, forms: [published.record] }).kind).toBe('valid')
  })

  test('restored sequences include deleted IDs retained in every published revision', () => {
    const state = structuredClone(createFormsState())
    const record = state.forms[0]
    if (!record) throw new Error('Missing record')
    const removal = removeFormField({ definition: record.draft.definition, questionId: 'q_5' })
    if (removal.kind !== 'removed') throw new Error('Repeat removal failed')
    record.draft.definition = removal.definition
    record.nextQuestionSequence = 6
    expect(parseFormsState(state).kind).toBe('invalid')
    record.nextQuestionSequence = 7
    expect(parseFormsState(state).kind).toBe('valid')
    const reused = saveFormDraft({ record, definition: record.draft.definition, nextQuestionSequence: 6, at })
    expect(reused.kind).toBe('invalid')
  })

  test('added fields retain identities through move, delete, save and another add', () => {
    const record = firstRecord()
    const added = addFormField({ definition: record.draft.definition, nextQuestionSequence: record.nextQuestionSequence, type: 'text' })
    expect(added.questionId).toBe('q_7')
    const moved = moveFormField({ definition: added.definition, questionId: added.questionId, direction: 'up' })
    expect(moved.questions.some(question => question.id === added.questionId)).toBe(true)
    expect(record.draft.definition.questions).toHaveLength(6)
    const removed = removeFormField({ definition: moved, questionId: added.questionId })
    if (removed.kind !== 'removed') throw new Error('Unreferenced field removal failed')
    const next = addFormField({ definition: removed.definition, nextQuestionSequence: added.nextQuestionSequence, type: 'textarea' })
    expect(next.questionId).toBe('q_8')
    expect(validateDefinition(next.definition).kind).toBe('valid')
  })

  test('the last field and a referenced source cannot be removed', () => {
    const record = firstRecord()
    expect(removeFormField({ definition: record.draft.definition, questionId: 'q_3' })).toEqual({ kind: 'referenced', questionIds: ['q_4'] })
    const local = createLocalForm({ forms: createFormsState().forms, at })
    expect(removeFormField({ definition: local.draft.definition, questionId: 'q_1' }).kind).toBe('lastField')
    expect(removeFormField({ definition: record.draft.definition, questionId: 'q_6' }).kind).toBe('lastField')
  })

  test('repeat removal checks child dependencies before removing its whole subtree', () => {
    const definition = structuredClone(firstRecord().draft.definition)
    const dependent: SurveyQuestion = { id: 'q_7', type: 'textarea', label: { en: 'Detail', fr: 'Détail' }, required: false, maxLength: 200,
      visibleWhen: { match: 'all', conditions: [{ questionId: 'q_6', operator: 'equals', value: 'yes' }] } }
    definition.questions.push(dependent)
    expect(removeFormField({ definition, questionId: 'q_5' })).toEqual({ kind: 'referenced', questionIds: ['q_7'] })
    const removed = removeFormField({ definition: firstRecord().draft.definition, questionId: 'q_5' })
    if (removed.kind !== 'removed') throw new Error('Unreferenced repeat removal failed')
    expect(removed.definition.questions.map(question => question.id)).toEqual(['q_1', 'q_2', 'q_3', 'q_4'])
    expect(validateDefinition(removed.definition).kind).toBe('valid')
  })

  test('local form IDs are independent of titles and never collide', () => {
    const forms = createFormsState().forms
    const first = createLocalForm({ forms, at })
    const second = createLocalForm({ forms: [...forms, first], at })
    expect(first.id).not.toBe(second.id)
    expect(first.published).toHaveLength(0)
    expect(parseFormsState({ version: 1, forms: [...forms, first, second] }).kind).toBe('valid')
  })

  test('restored duplicate records, revision order and unknown source references are rejected', () => {
    const state = createFormsState()
    const record = firstRecord()
    expect(parseFormsState({ version: 1, forms: [record, structuredClone(record)] }).kind).toBe('invalid')
    const changed = structuredClone(record)
    const revision = changed.published[0]
    if (!revision) throw new Error('Missing revision')
    revision.number = 2
    expect(parseFormsState({ version: 1, forms: [changed] }).kind).toBe('invalid')
    expect(parseFormsState({ ...state, forms: [{ ...record, financialSourceId: 'unknown' }] }).kind).toBe('invalid')
  })
})

describe('source-backed financial configuration and exact answers', () => {
  test('configuration is detached from frozen GCS fixtures', () => {
    expect(financialSource.id).toBe('gcs-agreement-2026-001')
    expect(financialSource.gcsOrganizationId).toBe('gcs-org-1001')
    expect(financialSource.reference).toBe('DEMO-GC-2026-001')
    expect(financialSource.title).toEqual({ en: 'Community connections', fr: 'Liens communautaires' })
    expect(financialSource.currency).toBe('CAD')
    expect(moneyCents(financialSource.agreementValue)).toBe(12500000n)
    const config = createFinancialConfig({ scope: 'staff', cadence: 'quarterly', balanceEnforcement: 'advisory' })
    expect(config.categories[0]?.subsections.map(value => value.id)).toEqual(['staff'])
    const subsection = config.categories[0]?.subsections[0]
    if (!subsection) throw new Error('Missing staff combination')
    subsection.allocatedAmount = '0.00'
    expect(financialSource.categories[0]?.subsections[0]?.allocatedAmount).toBe('75000.00')
    expect(Object.isFrozen(financialSource.categories[0]?.subsections)).toBe(true)
  })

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
    const record = financialRecord()
    const definition = structuredClone(record.draft.definition)
    const field = definition.questions.find(question => question.type === 'claim')
    if (!field || field.type !== 'claim') throw new Error('Missing Claim field')
    field.config = { ...field.config, currency: 'USD', balanceEnforcement: 'advisory' }
    const answers: SurveyAnswers = { q_1: 'Fictional progress', [field.id]: JSON.stringify(answer) }
    const before = JSON.stringify({ definition, answers, published: record.published })
    expect(validateAnswers(definition, answers)).toEqual({})
    expect(previewRuleMessages({ definition, answers, locale: 'fr' })[field.id]).toBeUndefined()
    const advisories = financialAdvisories(field, answers[field.id] ?? '')
    expect(advisories.map(issue => normalizedSpaces(financialDisplayMessage({ issue, currency: field.config.currency, locale: 'en' }))))
      .toContain('The combined subsection amount cannot exceed its remaining amount: USD 60,000.00.')
    expect(advisories.map(issue => normalizedSpaces(financialDisplayMessage({ issue, currency: field.config.currency, locale: 'fr' }))))
      .toContain('Le total de cette sous-section ne peut pas dépasser son solde : 60 000,00 USD.')
    expect(advisories.some(issue => 'limit' in issue && issue.limit === '60000.00')).toBe(true)
    expect(JSON.stringify({ definition, answers, published: record.published })).toBe(before)
  })
})

describe('preview route and repetition', () => {
  test('repeat labels follow current order while instance keys and retained answers stay stable', () => {
    const definition = firstRecord().draft.definition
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
    const record = firstRecord()
    const added = addFormField({ definition: record.draft.definition, nextQuestionSequence: record.nextQuestionSequence, type: 'repeat' })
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
    const definition = firstRecord().draft.definition
    const answers = { q_1: 'Project', q_2: 'Progress', q_3: 'no', q_4: 'Old hidden text' }
    const resolved = resolveSurvey(definition, answers)
    expect(resolved.questionIds).not.toContain('q_4')
    expect(validateAnswers(definition, answers)).toEqual({})
    expect(validateSurveyAnswers(definition, answers).answers).not.toHaveProperty('q_4')
  })

  test('repeated answers keep separate stable keys and validation destinations', () => {
    const definition = firstRecord().draft.definition
    const answers = { q_1: 'Project', q_2: 'Progress', q_3: 'no',
      q_5: JSON.stringify([{ id: 'r_contactA', value: '' }, { id: 'r_contactB', value: '' }]),
      'q_6@r_contactA': 'Alex', 'q_6@r_contactB': '' }
    expect(resolveSurvey(definition, answers).questionIds).toEqual(['q_1', 'q_2', 'q_3', 'q_5', 'q_6@r_contactA', 'q_6@r_contactB'])
    expect(validateAnswers(definition, answers)).toEqual({ 'q_6@r_contactB': 'required' })
    expect(parseList(JSON.stringify([{ id: 'r_same', value: '' }, { id: 'r_same', value: '' }]))).toEqual([])
    expect(parseList('{broken')).toEqual([])
  })

  test('financial fields cannot be placed inside repeated scope', () => {
    const record = financialRecord()
    const added = addFormField({ definition: record.draft.definition, nextQuestionSequence: record.nextQuestionSequence, type: 'repeat' })
    const definition: SurveyDefinition = added.definition
    const page = definition.pages[0]
    const group = page?.groups[0]
    if (!page || !group) throw new Error('Missing repeating group')
    page.questionIds = page.questionIds.filter(id => id !== 'q_2')
    group.questionIds.push('q_2')
    expect(validateDefinition(definition).kind).toBe('invalid')
  })
})

describe('agency form catalogues', () => {
  test('restores earlier manual forms in the seeded stream section with their identities and draft history', () => {
    const current = createFormsState()
    const forms = current.forms.map(({ sectionId, ...legacyRecord }) => legacyRecord)
    const restored = parseFormsState({ version: 1, forms })
    expect(restored).toEqual({ kind: 'valid', state: current })
    expect(manualFundingRecords.some(item => item.kind === 'stream' && item.id === manualFormSection.streamId)).toBe(true)
  })

  test('extension seeds separate opportunity forms from stream sections and reject cross-agency restore', () => {
    const extension = createFormsState('agency-extension')
    expect(extension.forms.map(record => [record.sectionId, record.opportunityId])).toEqual([
      [extensionFormSection.id, undefined], [undefined, extensionFormOpportunityId],
    ])
    expect(extensionFundingRecords.some(item => item.kind === 'opportunity' && item.id === extensionFormOpportunityId && item.parentId === extensionFormSection.streamId)).toBe(true)
    expect(parseFormsState(extension, 'agency-manual').kind).toBe('invalid')
    expect(parseFormsState(createFormsState(), 'agency-extension').kind).toBe('invalid')
  })

  test('round trips bilingual sections and multiple forms without conflating their funding associations', () => {
    const agencyId = 'agency-extension'
    const state = createFormsState(agencyId)
    const streamId = extensionFormSection.streamId
    const section = createFormSection({ sections: state.sections, streamId, input: { en: ' Wrap-up ', fr: ' Bilan ' } })
    if (!section) throw new Error('Section not created')
    expect(section).toEqual({ id: 'section-local-1', streamId, name: { en: 'Wrap-up', fr: 'Bilan' } })
    state.sections.push(section)
    expect(createFormSection({ sections: state.sections, streamId, input: { en: 'Review', fr: 'Examen' } })?.id).toBe('section-local-2')
    for (const association of [{ sectionId: section.id }, { opportunityId: extensionFormOpportunityId }, { sectionId: section.id }]) {
      state.forms.push(createLocalForm({ forms: state.forms, at, agencyId, association }))
    }
    const roundTrip = parseFormsState(JSON.parse(JSON.stringify(state)), agencyId)
    expect(roundTrip).toEqual({ kind: 'valid', state })
    expect(state.forms.filter(record => record.sectionId === section.id)).toHaveLength(2)
    expect(state.forms.filter(record => record.opportunityId === extensionFormOpportunityId)).toHaveLength(2)
    expect(parseFormsState({ ...state, sections: [extensionFormSection] }, agencyId).kind).toBe('invalid')
    expect(createFormSection({ sections: state.sections, streamId, input: { en: 'Wrap-up', fr: ' ' } })).toBeNull()
  })

  test('draft saves and publications reject records from another agency and preserve the other catalogue', () => {
    const agencyId = 'agency-extension'
    const manual = createFormsState()
    const before = structuredClone(manual)
    const extension = createFormsState(agencyId)
    const manualRecord = manual.forms[0]
    const extensionRecord = extension.forms.find(record => record.opportunityId === extensionFormOpportunityId)
    if (!manualRecord || !extensionRecord) throw new Error('Missing agency forms')

    for (const commit of [saveFormDraft, publishFormRevision]) {
      for (const [record, activeAgencyId] of [[manualRecord, agencyId], [extensionRecord, 'agency-manual']] as const) {
        expect(commit({ agencyId: activeAgencyId, record, definition: record.draft.definition,
          nextQuestionSequence: record.nextQuestionSequence, at }).kind).toBe('invalid')
      }
    }
    const definition = structuredClone(extensionRecord.draft.definition)
    definition.title = { en: 'Updated application', fr: 'Demande mise à jour' }
    const saved = saveFormDraft({ agencyId, record: extensionRecord, definition, nextQuestionSequence: extensionRecord.nextQuestionSequence, at })
    if (saved.kind !== 'saved') throw new Error('Extension draft not saved')
    const published = publishFormRevision({ agencyId, record: saved.record, definition,
      nextQuestionSequence: saved.record.nextQuestionSequence, at })
    if (published.kind !== 'published') throw new Error('Extension draft not published')
    expect(published.record.opportunityId).toBe(extensionFormOpportunityId)
    expect(published.revision.definition.title).toEqual(definition.title)
    expect(published.record.published[0]).toEqual(extensionRecord.published[0])
    expect(manual).toEqual(before)
  })

  test('configures financial fields with the active agency capture only', () => {
    const agencyId = 'agency-extension'
    const state = createFormsState(agencyId)
    const record = state.forms[0]
    if (!record) throw new Error('Missing extension form')
    const change = addFormField({ agencyId, definition: record.draft.definition, nextQuestionSequence: record.nextQuestionSequence, type: 'claim' })
    expect(validateDefinition(change.definition, agencyId).kind).toBe('valid')
    expect(validateDefinition(change.definition).kind).toBe('invalid')
  })
})

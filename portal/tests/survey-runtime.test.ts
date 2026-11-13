import { describe, expect, test } from 'bun:test'
import { createDemoForms, demoFinancialConfig, surveySchema, validateAnswers, resolveSurvey, parseMoneyDraft, financialTotal,
  emptyClaimAnswer, emptyForecastAnswer, financialIssues, financialAdvisories, financialPeriods, moneyCents, financialConfigSchema, formDefinition,
  fieldRuleFeedback, fieldRuleErrors, financialMessage, presentFinancialMessage, presentOrdinaryMessage, removeRepeatItem, repeatInstanceOrdinals } from '../app/survey'
import type { ForecastQuestion, ClaimQuestion, SurveyQuestion, SurveyError } from '../app/survey'
import { agreementSchema, opportunitySchema } from '../app/domain/models'
import { createSeedState } from '../app/domain/fixtures'
import { projectEntryLayout } from '../app/survey/entry-layout'
import type { EntryRenderNode } from '../app/survey/entry-layout'
import type { SurveyDefinition, SurveyAnswers, AdvancedGroup } from '../app/survey'

const forms = createDemoForms()
const application = forms.find(form => form.id === 'project')!.definition
const forecast = (cadence: 'monthly' | 'quarterly'): ForecastQuestion => ({ id: 'outlook', type: 'forecast', required: true,
  label: { en: 'Outlook', fr: 'Perspectives' }, config: demoFinancialConfig(cadence) })
const claim: ClaimQuestion = { id: 'expenses', type: 'claim', required: true, label: { en: 'Expenses', fr: 'Dépenses' }, config: demoFinancialConfig() }
const claimAnswer = (amounts: string[], sameSubsection = false) => ({ ...emptyClaimAnswer(), rows: amounts.map((amount, index) => ({
  id: `r_${index + 1}`, categoryId: 'delivery', subsectionId: sameSubsection || index === 0 ? 'staff' : 'supplies', description: 'Fictional expense', amount
})) })

describe('adapted browser-safe survey runtime', () => {
  test('all representative templates pass schema validation including repeating groups', () => {
    for (const form of forms) expect(surveySchema.safeParse(form.definition).success).toBe(true)
  })
  test('conditional answers appear only on the active branch and hidden answers are pruned', () => {
    expect(resolveSurvey(application, { partners: 'no', partnerDetails: 'old draft' }).answers).not.toHaveProperty('partnerDetails')
    expect(validateAnswers(application, { partners: 'no' })).not.toHaveProperty('partnerDetails')
    expect(validateAnswers(application, { partners: 'yes' })).toHaveProperty('partnerDetails')
  })
  test('repeating contacts are validated per instance and draft preserves incomplete answers', () => {
    const answers = { projectName: 'Project', summary: 'A fictional project', partners: 'no', contacts: JSON.stringify([{ id: 'r_1', value: '' }]), 'contactName@r_1': 'Example' }
    expect(validateAnswers(application, answers)).toHaveProperty('contactEmail@r_1')
    expect(validateAnswers(application, answers, 'draft')).not.toHaveProperty('contactEmail@r_1')
    expect(validateAnswers(application, { ...answers, 'contactEmail@r_1': 'person@example.test' })).toEqual({})
  })
  test('distinct blank, invalid, zero and exact cents', () => {
    expect(parseMoneyDraft('')).toEqual({ kind: 'blank' })
    expect(parseMoneyDraft('oops')).toEqual({ kind: 'invalid' })
    expect(parseMoneyDraft('0')).toEqual({ kind: 'valid', cents: 0n })
    expect(parseMoneyDraft('0.001')).toEqual({ kind: 'invalid' })
    expect(moneyCents('0.10') + moneyCents('0.20')).toBe(30n)
  })
  test.each([
    { amount: '0', cents: 0n, total: '0.00' }, { amount: '0.00', cents: 0n, total: '0.00' },
    { amount: '0,00', cents: 0n, total: '0.00' }, { amount: '-0,00', cents: 0n, total: '0.00' },
    { amount: '1', cents: 100n, total: '1.00' }, { amount: '1.2', cents: 120n, total: '1.20' },
    { amount: '1,2', cents: 120n, total: '1.20' }, { amount: '1.23', cents: 123n, total: '1.23' }, { amount: '1,23', cents: 123n, total: '1.23' }
  ])('financial answer $amount validates and totals exactly', ({ amount, cents, total }) => {
    const raw = JSON.stringify(claimAnswer([amount]))
    expect(parseMoneyDraft(amount)).toEqual({ kind: 'valid', cents })
    expect(financialIssues(claim, raw)).toEqual([])
    expect(financialTotal(claim, raw)).toBe(total)
    expect(validateAnswers(formDefinition(claim.label, [claim]), { expenses: raw })).toEqual({})
  })
  test.each(['oops', '0.001', '0,001', '1,234', '1.234', '1,234.56', '1.234,56', '1,2,3', '1 234,56', '1\u00a0234,56', '1\u202f234,56', '$1,23', '1,23 CAD', '1e2', '+1,23', '01,23', ',23', '.23', '1,', '1.', ' 1,23 ', 'NaN', 'Infinity', '100000000000000000,00', '-100000000000000000,00'])('invalid financial answer %s blocks validation and totals', amount => {
    const raw = JSON.stringify(claimAnswer([amount]))
    expect(parseMoneyDraft(amount)).toEqual({ kind: 'invalid' })
    expect(financialIssues(claim, raw)).toContainEqual({ path: 'rows.0.amount', code: 'money' })
    expect(financialTotal(claim, raw)).toBeNull()
    expect(validateAnswers(formDefinition(claim.label, [claim]), { expenses: raw })).toHaveProperty('expenses')
  })
  test('blank and whitespace retain their draft and required distinctions', () => {
    for (const amount of ['', ' ']) {
      const raw = JSON.stringify(claimAnswer([amount]))
      expect(parseMoneyDraft(amount)).toEqual({ kind: 'blank' })
      expect(financialTotal(claim, raw)).toBeNull()
      expect(financialIssues(claim, raw)).toContainEqual({ path: 'rows.0.amount', code: amount ? 'money' : 'required' })
      expect(financialIssues(claim, raw, 'draft')).toEqual(amount ? [{ path: 'rows.0.amount', code: 'money' }] : [])
    }
  })
  test('comma answers retain numeric(19,2) bounds and canonical inputs stay dot-only', () => {
    const maximum = '99999999999999999.99'
    const question = { ...claim, config: { ...claim.config, agreementValue: maximum, alreadyClaimed: '0', categories: claim.config.categories.map(category => ({
      ...category, subsections: category.subsections.map(subsection => ({ ...subsection, allocatedAmount: maximum, alreadyClaimed: '0' }))
    })) } }
    const raw = JSON.stringify(claimAnswer(['99999999999999999,99']))
    expect(financialConfigSchema.safeParse(question.config).success).toBe(true)
    expect(parseMoneyDraft('99999999999999999,99')).toEqual({ kind: 'valid', cents: 9999999999999999999n })
    expect(financialIssues(question, raw)).toEqual([])
    expect(financialTotal(question, raw)).toBe(maximum)
    const negative = JSON.stringify(claimAnswer(['-99999999999999999,99']))
    expect(financialIssues({ ...question, config: { ...question.config, allowNegative: true } }, negative)).toEqual([])
    expect(financialTotal(question, negative)).toBe('-99999999999999999.99')
    expect(() => moneyCents('1,23')).toThrow()
    expect(financialConfigSchema.safeParse({ ...question.config, agreementValue: '1,23' }).success).toBe(false)
    expect(financialConfigSchema.safeParse({ ...question.config, alreadyClaimed: '1,23' }).success).toBe(false)
    for (const key of ['allocatedAmount', 'alreadyClaimed']) expect(financialConfigSchema.safeParse({ ...question.config,
      categories: question.config.categories.map(category => ({ ...category, subsections: category.subsections.map(subsection => ({ ...subsection, [key]: '1,23' })) }))
    }).success).toBe(false)
    const state = createSeedState()
    for (const key of ['value', 'paid']) expect(agreementSchema.safeParse({ ...state.agreements[0], [key]: '1,23' }).success).toBe(false)
    expect(opportunitySchema.safeParse({ ...state.opportunities[0], amount: '1,23' }).success).toBe(false)
  })
  test.each(['monthly', 'quarterly'] as const)('%s cadence creates and requires exactly its configured periods', cadence => {
    const question = forecast(cadence)
    const count = cadence === 'monthly' ? 12 : 4
    expect(financialPeriods(question.config)).toHaveLength(count)
    const answer = emptyForecastAnswer(question.config)
    expect(answer.rows[0]?.amounts).toHaveLength(count)
    expect(financialIssues(question, JSON.stringify(answer))).not.toEqual([])
    for (const row of answer.rows) row.amounts.fill('0')
    expect(financialIssues(question, JSON.stringify(answer))).toEqual([])
    expect(financialTotal(question, JSON.stringify(answer))).toBe('0.00')
    answer.rows[0]!.amounts[0] = '0.10'
    answer.rows[1]!.amounts[1] = '0,20'
    expect(financialIssues(question, JSON.stringify(answer))).toEqual([])
    expect(financialTotal(question, JSON.stringify(answer))).toBe('0.30')
    expect(validateAnswers(formDefinition(question.label, [question]), { outlook: JSON.stringify(answer) })).toEqual({})
    answer.rows[1]!.amounts[1] = 'oops'
    expect(financialIssues(question, JSON.stringify(answer))).toEqual([{ path: 'rows.1.amounts.1', code: 'money' }])
    expect(financialTotal(question, JSON.stringify(answer))).toBeNull()
    answer.rows[1]!.amounts[1] = '0,20'
    answer.rows[0]!.amounts.push('0')
    expect(financialIssues(question, JSON.stringify(answer))).not.toEqual([])
  })
  test('claim validation checks allowed combinations, reporting period, descriptions and balances', () => {
    const answer = { ...emptyClaimAnswer(), rows: [{ id: 'r_1', categoryId: 'delivery', subsectionId: 'staff', amount: '0.10', description: 'Work' },
      { id: 'r_2', categoryId: 'delivery', subsectionId: 'supplies', amount: '0,20', description: 'Paper' }] }
    expect(financialIssues(claim, JSON.stringify(answer))).toEqual([])
    expect(financialTotal(claim, JSON.stringify(answer))).toBe('0.30')
    expect(financialIssues(claim, JSON.stringify({ ...answer, periodStart: 5, periodEnd: 2 })).some(issue => issue.code === 'period')).toBe(true)
    answer.rows[0]!.subsectionId = 'unknown'
    expect(financialIssues(claim, JSON.stringify(answer)).some(issue => issue.code === 'choice')).toBe(true)
    answer.rows[0]!.subsectionId = 'staff'
    answer.rows[0]!.amount = '60000.01'
    expect(financialIssues(claim, JSON.stringify(answer)).some(issue => issue.code === 'overSubsection')).toBe(true)
    answer.rows[0]!.amount = ''
    expect(financialTotal(claim, JSON.stringify(answer))).toBeNull()
  })
  test('mixed decimals preserve full balances, repeated-row aggregation, advisories and negative policy', () => {
    const full = JSON.stringify(claimAnswer(['60000,00', '40000.00']))
    expect(financialIssues(claim, full)).toEqual([])
    expect(financialTotal(claim, full)).toBe('100000.00')
    const subsection = JSON.stringify(claimAnswer(['60000,01', '39999.99']))
    expect(financialIssues(claim, subsection)).toEqual([{ path: 'rows.0.amount', code: 'overSubsection', limit: '60000.00' }])
    const repeated = JSON.stringify(claimAnswer(['30000.00', '30000,01'], true))
    expect(financialIssues(claim, repeated)).toEqual([
      { path: 'rows.0.amount', code: 'overSubsection', limit: '60000.00' }, { path: 'rows.1.amount', code: 'overSubsection', limit: '60000.00' }
    ])
    const over = JSON.stringify(claimAnswer(['60000,01', '40000.00']))
    expect(financialIssues(claim, over).map(issue => issue.code)).toEqual(['overAgreement', 'overAgreement', 'overSubsection'])
    const advisory: ClaimQuestion = { ...claim, config: { ...claim.config, balanceEnforcement: 'advisory' } }
    expect(financialIssues(advisory, over)).toEqual([])
    expect(financialAdvisories(advisory, over)).toEqual(financialIssues(claim, over))
    const negative = JSON.stringify(claimAnswer(['-0,20', '0.10']))
    expect(financialIssues(claim, negative)).toEqual([{ path: 'rows.0.amount', code: 'negative' }])
    expect(financialIssues({ ...claim, config: { ...claim.config, allowNegative: true } }, negative)).toEqual([])
    expect(financialTotal(claim, negative)).toBe('-0.10')
    for (const cadence of ['monthly', 'quarterly'] satisfies ('monthly' | 'quarterly')[]) {
      const question = forecast(cadence), answer = emptyForecastAnswer(question.config)
      for (const row of answer.rows) row.amounts.fill('0')
      answer.rows[0]!.amounts[0] = '60000,00'; answer.rows[1]!.amounts[0] = '40000.00'
      expect(financialIssues(question, JSON.stringify(answer))).toEqual([])
      expect(financialTotal(question, JSON.stringify(answer))).toBe('100000.00')
      answer.rows[1]!.amounts[0] = '0'
      answer.rows[0]!.amounts[0] = '30000.00'; answer.rows[0]!.amounts[1] = '30000,01'
      expect(financialIssues(question, JSON.stringify(answer)).filter(issue => issue.code === 'overSubsection')).toHaveLength(cadence === 'monthly' ? 12 : 4)
    }
  })
  test('financial issues retain exact edited-control paths and hidden-choice fallback', () => {
    const answer = claimAnswer([''])
    answer.periodStart = 3; answer.periodEnd = 2
    answer.rows[0]!.categoryId = ''; answer.rows[0]!.subsectionId = ''; answer.rows[0]!.description = ''
    expect(financialIssues(claim, JSON.stringify(answer))).toEqual([
      { path: 'periodEnd', code: 'period' }, { path: 'rows.0.categoryId', code: 'required' }, { path: 'rows.0.subsectionId', code: 'required' },
      { path: 'rows.0.description', code: 'required' }, { path: 'rows.0.amount', code: 'required' }
    ])
    const lineItems: ClaimQuestion = { ...claim, config: { ...claim.config, categories: claim.config.categories.map(category => ({
      ...category, subsections: category.subsections.map(subsection => ({ ...subsection, lineItems: [{ id: 'facilitators', label: { en: 'Facilitators', fr: 'Animation' } }] }))
    })) } }
    const row = { ...claimAnswer(['0']).rows[0]!, lineItemId: '' }
    expect(financialIssues(lineItems, JSON.stringify({ ...emptyClaimAnswer(), rows: [row] }))).toEqual([{ path: 'rows.0.lineItemId', code: 'required' }])
    row.lineItemId = 'unknown'
    expect(financialIssues(lineItems, JSON.stringify({ ...emptyClaimAnswer(), rows: [row] }))).toEqual([{ path: 'rows.0.lineItemId', code: 'choice' }])
    expect(financialIssues(claim, JSON.stringify({ ...emptyClaimAnswer(), rows: [row] }))).toEqual([{ path: 'rows.0.lineItemId', code: 'choice' }])
  })
})

describe('ordinary corrective presentation follows authoritative codes', () => {
  test.each(['en', 'fr'] as const)('actual base failures receive specific %s guidance without changing raw answers or snapshots', locale => {
    const label = { en: 'Answer', fr: 'Réponse' }
    const fields: SurveyQuestion[] = [
      { id: 'required', type: 'text', required: true, maxLength: 10, label },
      { id: 'email', type: 'email', required: false, label },
      { id: 'number', type: 'number', required: false, label },
      { id: 'date', type: 'date', required: false, label },
      { id: 'choice', type: 'select', required: false, label, options: [{ value: 'yes', label }] },
      { id: 'length', type: 'text', required: false, maxLength: 3, label },
      { id: 'long', type: 'textarea', required: false, maxLength: 4, label },
    ]
    const definition = formDefinition(label, fields)
    const answers = { required: '', email: 'not-an-email', number: '1,5', date: '2026-02-30', choice: 'missing', length: 'four', long: '12345', legacy: ' Raw saved answer\n' }
    const snapshot = structuredClone({ definition, answers, attachments: [] }), before = JSON.stringify(snapshot)
    const errors = validateAnswers(definition, answers)
    expect(errors).toEqual({ required: 'required', email: 'email', number: 'number', date: 'date', choice: 'choice', length: 'length', long: 'length', legacy: 'unknown' })
    const expected: Record<string, readonly [string, string]> = {
      required: ['Complete this answer.', 'Répondez à cette question.'],
      email: ['Enter an email address such as name@example.com.', 'Saisissez une adresse courriel comme nom@example.com.'],
      number: ['Enter a number using a period for decimals.', 'Saisissez un nombre avec un point pour les décimales.'],
      date: ['Enter a valid date (YYYY-MM-DD).', 'Saisissez une date valide (AAAA-MM-JJ).'],
      choice: ['Choose an available option.', 'Choisissez une option proposée.'],
      length: ['Use no more than 3 characters.', 'Utilisez au plus 3 caractères.'],
      long: ['Use no more than 4 characters.', 'Utilisez au plus 4 caractères.'],
      legacy: ['A saved answer is not recognized in this form.', 'Une réponse enregistrée n’est pas reconnue dans ce formulaire.'],
    }
    for (const [id, code] of Object.entries(errors)) {
      expect(presentOrdinaryMessage({ code, locale, question: fields.find(field => field.id === id) })).toBe(expected[id]?.[locale === 'fr' ? 1 : 0])
    }
    for (const number of ['0', '1.5']) expect(validateAnswers(definition, { ...answers, number })).not.toHaveProperty('number')
    expect(JSON.stringify(snapshot)).toBe(before)
    expect(answers).toEqual(snapshot.answers)
    expect(definition).toEqual(snapshot.definition)
  })
  test.each(['en', 'fr'] as const)('absent-detail fallbacks cover all codes while authored and financial first details remain authoritative in %s', locale => {
    const codes = ['required', 'email', 'number', 'date', 'choice', 'length', 'unknown', 'rule'] satisfies SurveyError[]
    for (const code of codes) expect(presentOrdinaryMessage({ code, locale }).length).toBeGreaterThan(0)
    expect(presentOrdinaryMessage({ code: 'length', locale })).toBe(locale === 'fr' ? 'Raccourcissez cette réponse.' : 'Shorten this answer.')
    expect(presentOrdinaryMessage({ code: 'choice', locale })).toBe(locale === 'fr' ? 'Vérifiez les choix ou les entrées de cette réponse.' : 'Check the selections or entries in this answer.')
    const label = { en: 'Code', fr: 'Code' }
    const definition = formDefinition(label, [{ id: 'code', type: 'text', label, required: false, maxLength: 100, rules: [{ kind: 'format', format: 'identifier' }] }])
    const answers = { code: 'bad code' }, feedback = fieldRuleFeedback(definition, answers, 'submit', locale).code
    expect(validateAnswers(definition, answers)).toEqual({ code: 'rule' })
    expect(feedback?.source.kind).toBe('rule')
    expect(feedback?.message).not.toBe(presentOrdinaryMessage({ code: 'rule', locale }))
    const financial = fieldRuleFeedback(formDefinition(claim.label, [{ ...claim, rules: [{ kind: 'count', min: 2 }] }]), { expenses: JSON.stringify(claimAnswer(['oops'])) }, 'submit', locale).expenses
    expect(financial?.source.kind).toBe('financial')
    expect(financial?.message).not.toBe(presentOrdinaryMessage({ code: 'rule', locale }))
  })
})

describe('repeat removal respects definition ownership', () => {
  const label = (en: string) => ({ en, fr: en })
  const repeat = (id: string) => ({ id, type: 'repeat', label: label(id), required: false, maxItems: 10 } as const)
  const text = (id: string, hidden = false) => ({ id, type: 'text', label: label(id), required: false, maxLength: 100,
    ...(hidden ? { visibleWhen: { match: 'all', conditions: [{ questionId: 'mode', operator: 'equals', value: 'show' }] } } : {}) })
  const rows = (...ids: string[]) => JSON.stringify(ids.map(id => ({ id, value: '' })))
  test.each(['repeat', 'list'] as const)('current %s ordinals follow each source order after removal and addition without changing stable identities', type => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: label('Current order'), questions: [{ ...repeat('left'), type }, repeat('right'), text('leftName'), text('rightName')],
      pages: [{ id: 'page', title: label('Page'), questionIds: ['left', 'right'], branches: [], groups: [
        { id: 'leftGroup', title: label('Left'), repeatFor: 'left', questionIds: ['leftName'], groups: [] },
        { id: 'rightGroup', title: label('Right'), repeatFor: 'right', questionIds: ['rightName'], groups: [] },
      ] }] })
    const answers = { left: rows('r_1', 'r_2'), right: rows('r_7', 'r_2'), 'leftName@r_1': ' First raw\n', 'leftName@r_2': ' Sibling raw\n', 'rightName@r_2': ' Other source raw\n' }
    const snapshot = structuredClone({ definition, answers, attachments: [{ id: 'attachment', name: 'Fictional.txt', size: 1, type: 'text/plain' }] })
    const before = JSON.stringify(snapshot)
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'leftName@r_2' })).toEqual([2])
    const removed = removeRepeatItem({ definition, answers, questionId: 'left', rowId: 'r_1' })
    const added = { ...removed, left: rows('r_2', 'r_3'), 'leftName@r_3': ' New raw\n' }
    const addedBefore = JSON.stringify(added)
    expect(repeatInstanceOrdinals({ definition, answers: added, questionId: 'leftName@r_2' })).toEqual([1])
    expect(repeatInstanceOrdinals({ definition, answers: added, questionId: 'leftName@r_3' })).toEqual([2])
    expect(repeatInstanceOrdinals({ definition, answers: added, questionId: 'leftName@r_1' })).toBeNull()
    expect(repeatInstanceOrdinals({ definition, answers: added, questionId: 'rightName@r_2' })).toEqual([2])
    expect(added['leftName@r_2']).toBe(' Sibling raw\n')
    expect(JSON.stringify(added)).toBe(addedBefore)
    expect(JSON.stringify({ definition, answers, attachments: snapshot.attachments })).toBe(before)
  })
  test('nested display paths use each current parent instance and preserve hidden scoped values', () => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: label('Nested order'), questions: [text('mode'), repeat('outer'), repeat('inner'), text('name'), text('hiddenName', true)],
      pages: [{ id: 'page', title: label('Page'), questionIds: ['mode', 'outer'], branches: [], groups: [
        { id: 'outerGroup', title: label('Outer'), repeatFor: 'outer', questionIds: ['inner'], groups: [
          { id: 'innerGroup', title: label('Inner'), repeatFor: 'inner', questionIds: ['name', 'hiddenName'], groups: [] },
        ] },
      ] }] })
    const answers = { mode: 'hide', outer: rows('r_9', 'r_2'), 'inner@r_9': rows('r_4', 'r_1'), 'inner@r_2': rows('r_1', 'r_4'), 'hiddenName@r_9@r_1': ' hidden raw\n' }
    const before = JSON.stringify({ definition, answers })
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'name@r_9@r_1' })).toEqual([1, 2])
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'name@r_2@r_1' })).toEqual([2, 1])
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'inner@r_2' })).toEqual([2])
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'hiddenName@r_9@r_1' })).toEqual([1, 2])
    const reordered = { ...answers, outer: rows('r_2', 'r_9'), 'inner@r_9': rows('r_1', 'r_4') }
    expect(repeatInstanceOrdinals({ definition, answers: reordered, questionId: 'name@r_9@r_1' })).toEqual([2, 1])
    expect(repeatInstanceOrdinals({ definition, answers: { ...answers, 'inner@r_2': '[]' }, questionId: 'name@r_2@r_1' })).toBeNull()
    expect(JSON.stringify({ definition, answers })).toBe(before)
  })
  test('display ordinals distinguish an ancestor source instance depth from its owned row slot', () => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: label('Ancestor order'), questions: [repeat('source'), repeat('outer'), text('name')],
      pages: [{ id: 'page', title: label('Page'), questionIds: ['source', 'outer'], branches: [], groups: [
        { id: 'outerGroup', title: label('Outer'), repeatFor: 'outer', questionIds: [], groups: [
          { id: 'sourceGroup', title: label('Source'), repeatFor: 'source', questionIds: ['name'], groups: [] },
        ] },
      ] }] })
    const answers = { source: rows('r_8', 'r_1'), outer: rows('r_9', 'r_2'), 'source@r_2': rows('r_1', 'r_8') }
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'name@r_2@r_8' })).toEqual([2, 1])
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'name@r_9@r_1' })).toEqual([1, 2])
    expect(answers['source@r_2']).toBe(rows('r_1', 'r_8'))
  })
  test('unknown, missing and malformed instances never invent display ordinals', () => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: label('Unavailable order'), questions: [text('plain'), repeat('source'), text('name')],
      pages: [{ id: 'page', title: label('Page'), questionIds: ['plain', 'source'], branches: [], groups: [
        { id: 'sourceGroup', title: label('Source'), repeatFor: 'source', questionIds: ['name'], groups: [] },
      ] }] })
    const answers = { source: rows('r_2') }
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'plain' })).toEqual([])
    for (const questionId of ['unknown@r_2', 'plain@r_2', 'name', 'name@r_missing', 'name@r_2@r_extra'])
      expect(repeatInstanceOrdinals({ definition, answers, questionId })).toBeNull()
    expect(repeatInstanceOrdinals({ definition, answers: { source: 'not a list' }, questionId: 'name@r_2' })).toBeNull()
  })
  test.each(['repeat', 'list'] as const)('independent %s sources sharing r_1 preserve the other repeat and every retained raw string', type => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: label('Independent'), questions: [{ ...repeat('left'), type }, repeat('right'), text('leftName'), text('rightName')],
      pages: [{ id: 'page', title: label('Page'), questionIds: ['left', 'right'], branches: [], groups: [
        { id: 'leftGroup', title: label('Left'), repeatFor: 'left', questionIds: ['leftName'], groups: [] },
        { id: 'rightGroup', title: label('Right'), repeatFor: 'right', questionIds: ['rightName'], groups: [] },
      ] }] })
    const answers = { left: type === 'list' ? JSON.stringify([{ id: 'r_1', value: 'List source' }]) : rows('r_1'), right: rows('r_1'), 'leftName@r_1': 'remove', 'rightName@r_1': ' Right raw\n' }
    expect(validateAnswers(definition, answers)).toEqual({})
    const before = structuredClone(answers)
    const after = removeRepeatItem({ definition, answers, questionId: 'left', rowId: 'r_1' })
    expect(after).toEqual({ left: '[]', right: answers.right, 'rightName@r_1': ' Right raw\n' })
    expect(answers).toEqual(before)
    expect(removeRepeatItem({ definition, answers: after, questionId: 'left', rowId: 'r_1' })).toEqual(after)
  })
  test('nested removal deletes owned hidden/deep descendants and preserves other parents, siblings, scopes and snapshots', () => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: label('Nested'),
      questions: [text('mode'), repeat('left'), repeat('right'), text('hiddenRoot', true), text('leftName'), repeat('inner'), text('innerName'), text('hiddenInner', true), repeat('deep'), text('deepName'), text('rightName')],
      pages: [{ id: 'page', title: label('Page'), questionIds: ['mode', 'left', 'right', 'hiddenRoot'], branches: [], groups: [
        { id: 'leftGroup', title: label('Left'), repeatFor: 'left', questionIds: ['leftName', 'inner'], groups: [
          { id: 'innerGroup', title: label('Inner'), repeatFor: 'inner', questionIds: ['innerName', 'hiddenInner', 'deep'], groups: [
            { id: 'deepGroup', title: label('Deep'), repeatFor: 'deep', questionIds: ['deepName'], groups: [] },
          ] },
        ] }, { id: 'rightGroup', title: label('Right'), repeatFor: 'right', questionIds: ['rightName'], groups: [] },
      ] }] })
    const answers = { mode: 'hide', left: rows('r_1', 'r_2'), right: rows('r_1'), hiddenRoot: ' hidden root\n',
      'leftName@r_1': 'other outer', 'leftName@r_2': 'target outer', 'inner@r_1': rows('r_1'), 'inner@r_2': rows('r_1', 'r_2'),
      'innerName@r_1@r_1': ' other parent\n', 'innerName@r_2@r_1': 'remove', 'innerName@r_2@r_2': ' sibling\n',
      'hiddenInner@r_1@r_1': ' hidden other parent\n', 'hiddenInner@r_2@r_1': 'remove hidden', 'hiddenInner@r_2@r_2': ' hidden sibling\n',
      'deep@r_2@r_1': rows('r_1'), 'deepName@r_2@r_1@r_1': 'remove deep', 'rightName@r_1': ' unrelated right\n',
      'unknown@r_1': ' retain unknown\n', 'innerName@r_2@r_1@r_extra': ' retain malformed instance\n' }
    const snapshot = structuredClone({ definition, answers, attachments: [] }), before = JSON.stringify(snapshot)
    const after = removeRepeatItem({ definition, answers, questionId: 'inner@r_2', rowId: 'r_1' })
    const deleted = ['innerName@r_2@r_1', 'hiddenInner@r_2@r_1', 'deep@r_2@r_1', 'deepName@r_2@r_1@r_1']
    for (const key of deleted) expect(Object.hasOwn(after, key)).toBe(false)
    for (const [key, raw] of Object.entries(answers)) if (!deleted.includes(key) && key !== 'inner@r_2') expect(after[key]).toBe(raw)
    expect(after['inner@r_2']).toBe(rows('r_2'))
    expect(JSON.stringify(snapshot)).toBe(before)
    expect(answers['inner@r_2']).toBe(rows('r_1', 'r_2'))
  })
  test('an accessible earlier source repeated under extra context uses its actual lineage slot', () => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: label('Ancestor source'), questions: [repeat('source'), repeat('outer'), text('name')],
      pages: [{ id: 'page', title: label('Page'), questionIds: ['source', 'outer'], branches: [], groups: [
        { id: 'outerGroup', title: label('Outer'), repeatFor: 'outer', questionIds: [], groups: [
          { id: 'sourceGroup', title: label('Source'), repeatFor: 'source', questionIds: ['name'], groups: [] },
        ] },
      ] }] })
    const answers = { source: rows('r_1', 'r_2'), outer: rows('r_1', 'r_2'), 'name@r_1@r_1': 'remove', 'name@r_1@r_2': ' sibling source\n', 'name@r_2@r_1': 'remove under other outer' }
    expect(validateAnswers(definition, answers)).toEqual({})
    expect(removeRepeatItem({ definition, answers, questionId: 'source', rowId: 'r_1' })).toEqual({ source: rows('r_2'), outer: answers.outer, 'name@r_1@r_2': ' sibling source\n' })
  })
})

describe('authoritative first feedback', () => {
  const label = { en: 'Group owner', fr: 'Responsable du groupe' }
  const owner = { id: 'owner', type: 'text', label, required: false, maxLength: 100 } satisfies import('../app/survey').SurveyQuestion
  const member = { ...owner, id: 'member', label: { en: 'Optional member', fr: 'Membre facultatif' } }
  for (const locale of ['en', 'fr'] satisfies ('en' | 'fr')[]) for (const mode of ['draft', 'submit'] satisfies ('draft' | 'submit')[]) {
    test(`healthy ordinary owner retains group provenance in ${mode}/${locale}`, () => {
      const model = formDefinition(label, [member, { ...owner, rules: [{ kind: 'group', mode: 'all', questionIds: ['member', 'owner'] }] }])
      const answers = { member: '', owner: 'Valid owner value' }
      const expected = locale === 'en' ? 'Answer all of these questions: Optional member, Group owner.' : 'Répondez à toutes des questions suivantes: Membre facultatif, Responsable du groupe.'
      expect(validateAnswers(formDefinition(label, [member, owner]), answers, mode)).toEqual({})
      expect(validateAnswers(model, answers, mode)).toEqual(mode === 'submit' ? { owner: 'rule' } : {})
      const feedback = fieldRuleFeedback(model, answers, mode, locale)
      expect(fieldRuleErrors(model, answers, mode, locale)).toEqual(mode === 'submit' ? { owner: expected } : {})
      expect(feedback.owner?.message).toBe(mode === 'submit' ? expected : undefined)
      expect(feedback.owner?.source.kind).toBe(mode === 'submit' ? 'rule' : undefined)
      if (feedback.owner?.source.kind === 'rule') expect(feedback.owner.source.failure.rule.kind).toBe('group')
      expect(answers).toEqual({ member: '', owner: 'Valid owner value' })
      expect(fieldRuleErrors(model, answers)).toEqual(fieldRuleErrors(model, answers, 'submit', 'en', {}))
    })
  }
  test.each(['en', 'fr'] satisfies ('en' | 'fr')[])('first rule order and default/options semantics remain authoritative in %s', locale => {
    for (const first of ['format', 'length'] as const) {
      const format = { kind: 'format', format: 'identifier' } as const, length = { kind: 'length', min: 5 } as const
      const model = formDefinition(label, [{ ...owner, rules: first === 'format' ? [format, length] : [length, format] }])
      const feedback = fieldRuleFeedback(model, { owner: 'a b' }, 'submit', locale).owner
      expect(feedback?.source.kind).toBe('rule')
      if (feedback?.source.kind === 'rule') expect(feedback.source.failure.rule.kind).toBe(first)
      expect(fieldRuleErrors(model, { owner: 'a b' }, 'submit', locale).owner).toBe(first === 'format'
        ? locale === 'en' ? 'Enter a valid identifier (letters, digits, underscores or hyphens).' : 'Entrez un identifiant (lettres, chiffres, tirets bas ou traits d’union) valide.'
        : locale === 'en' ? 'Answer must contain at least 5 characters.' : 'La réponse doit contenir au moins 5 caractères.')
    }
    const date = formDefinition(label, [{ id: 'day', type: 'date', required: false, label,
      rules: [{ kind: 'compare', operator: 'greaterThanOrEqual', target: { kind: 'today', offsetDays: 1 } }] }])
    expect(surveySchema.safeParse(date).success).toBe(true)
    for (const today of ['2026-11-11', '2026-11-12']) {
      const feedback = fieldRuleFeedback(date, { day: '2026-11-12' }, 'submit', locale, { today })
      expect(Object.keys(feedback)).toEqual(today === '2026-11-11' ? [] : ['day'])
      expect(Object.keys(fieldRuleErrors(date, { day: '2026-11-12' }, 'submit', locale, { today }))).toEqual(Object.keys(feedback))
    }
    for (const api of [fieldRuleErrors, fieldRuleFeedback]) expect(() => api(date, { day: '2026-11-12' }, 'submit', locale, { today: '2026-02-30' })).toThrow('Rule evaluation date must be a real YYYY-MM-DD calendar date')
    const today = new Date().toISOString().slice(0, 10)
    expect(fieldRuleFeedback(date, { day: '2026-11-12' })).toEqual(fieldRuleFeedback(date, { day: '2026-11-12' }, 'submit', 'en', { today }))
    expect(validateAnswers(date, { day: '2026-02-30' })).toEqual({ day: 'date' })
  })
  test.each(['en', 'fr'] satisfies ('en' | 'fr')[])('financial base failures precede count rules in %s', locale => {
    const model = formDefinition(claim.label, [{ ...claim, rules: [{ kind: 'count', min: 2 }] }])
    const answer = claimAnswer(['oops']); answer.rows[0]!.description = ''
    const raw = JSON.stringify(answer)
    const feedback = fieldRuleFeedback(model, { expenses: raw }, 'submit', locale).expenses
    expect(feedback?.source).toEqual({ kind: 'financial', issue: { path: 'rows.0.description', code: 'required' } })
    expect(feedback?.message).toBe(locale === 'en' ? 'Complete this value.' : 'Renseignez cette valeur.')
    expect(fieldRuleErrors(model, { expenses: raw }, 'submit', locale).expenses).toBe(feedback?.message)
    const valid = fieldRuleFeedback(model, { expenses: JSON.stringify(claimAnswer(['1.00'])) }, 'submit', locale).expenses
    expect(valid?.source.kind).toBe('rule')
    if (valid?.source.kind === 'rule') expect(valid.source.failure.rule.kind).toBe('count')
  })
  test('limit display preserves canonical defaults, raw drafts, config and snapshots across currencies', () => {
    const limits = ['60000.00', '99999999999999999.99', '-99999999999999999.99']
    for (const locale of ['en', 'fr'] satisfies ('en' | 'fr')[]) for (const currency of ['CAD', 'EUR', 'USD'] satisfies import('../app/survey').FinancialConfig['currency'][]) for (const limit of limits) {
      const issue = { path: 'rows.0.amount', code: 'overSubsection', limit } as const
      const original = structuredClone(issue)
      const text = presentFinancialMessage({ issue, locale, currency })
      expect(financialMessage(issue, locale)).toContain(limit)
      expect(text).toContain(currency)
      expect(text).toContain(locale === 'fr' ? limit.slice(-3).replace('.', ',') : limit.slice(-3))
      expect(issue).toEqual(original)
      if (limit.includes('99999999999999999')) expect(text.replace(/[^0-9]/g, '')).toBe('9999999999999999999')
    }
    const answer = claimAnswer(['60000,01', '39999.99']), raw = JSON.stringify(answer)
    const model = formDefinition(claim.label, [claim]), snapshot = structuredClone({ model, raw, attachments: [] })
    const baseline = structuredClone(snapshot)
    const feedback = fieldRuleFeedback(model, { expenses: raw }).expenses
    if (feedback?.source.kind !== 'financial') throw new Error('Expected canonical financial feedback')
    expect(feedback.source.issue).toEqual({ path: 'rows.0.amount', code: 'overSubsection', limit: '60000.00' })
    expect(presentFinancialMessage({ issue: feedback.source.issue, locale: 'fr', currency: 'EUR' })).toContain('60')
    expect(financialTotal(claim, raw)).toBe('100000.00')
    expect(snapshot).toEqual(baseline)
    expect(raw).toContain('60000,01')
  })
})

describe('entry layout projection', () => {
  const title = (en: string) => ({ en, fr: en })
  const repeat = (id: string, maxItems = 10): SurveyQuestion => ({ id, type: 'repeat', label: title(id), required: false, maxItems })
  const text = (id: string): SurveyQuestion => ({ id, type: 'text', label: title(id), required: false, maxLength: 100 })
  const rows = (...ids: string[]) => JSON.stringify(ids.map(id => ({ id, value: '' })))
  const group = (id: string, repeatFor: string, questionIds: string[], groups: AdvancedGroup[] = []): AdvancedGroup => ({ id, title: title(id), repeatFor, questionIds, groups })
  const leaves = (nodes: readonly EntryRenderNode[]): string[] => nodes.flatMap(node => node.kind === 'entry' ? leaves(node.children) : [node.id])
  const entries = (nodes: readonly EntryRenderNode[]): Extract<EntryRenderNode, { kind: 'entry' }>[] => nodes.flatMap(node => node.kind === 'entry' ? [node, ...entries(node.children)] : [])
  const actions = (nodes: readonly EntryRenderNode[]): string[] => nodes.flatMap(node => node.kind === 'entry'
    ? [...(node.action.kind === 'primary' ? [node.row.domKey] : []), ...actions(node.children)]
    : node.kind === 'repeat-source' ? node.orphanRows.map(row => row.domKey) : node.kind === 'list-source' ? node.rows.map(row => row.domKey) : [])
  function inspect(definition: SurveyDefinition, answers: SurveyAnswers) {
    const before = JSON.stringify({ definition, answers }), canonical = resolveSurvey(definition, answers)
    const result = projectEntryLayout({ definition, answers })
    expect(result.route).toEqual(canonical)
    expect(result.pages.map(part => leaves(part.nodes))).toEqual(canonical.pages.map(page => page.activeQuestionIds))
    expect(result.pages.flatMap(part => actions(part.nodes)).sort()).toEqual(result.rows.map(row => row.domKey).sort())
    expect(new Set(result.pages.flatMap(part => actions(part.nodes))).size).toBe(result.rows.length)
    expect(JSON.stringify({ definition, answers })).toBe(before)
    expect(projectEntryLayout({ definition, answers })).toEqual(result)
    return result
  }
  function single(questions: SurveyQuestion[], direct: string[], groups: AdvancedGroup[]): SurveyDefinition {
    return surveySchema.parse({ schemaVersion: 6, title: title('Entry layout'), questions,
      pages: [{ id: 'page', title: title('Page'), questionIds: direct, branches: [], groups }] })
  }
  test('shipped definitions retain every exact page/leaf identity and current source row order', () => {
    for (const form of createDemoForms()) inspect(form.definition, {})
    const answers = { partners: 'no', contacts: rows('r_3', 'r_1'), 'contactName@r_3': ' Raw name\n', 'contactEmail@r_1': 'raw@example.test' }
    const result = inspect(application, answers)
    expect(result.pages.flatMap(part => leaves(part.nodes))).toEqual(['projectName', 'summary', 'partners', 'contacts', 'contactName@r_3', 'contactEmail@r_3', 'contactName@r_1', 'contactEmail@r_1'])
    expect(result.rows.map(row => row.owner)).toEqual([{ questionId: 'contacts', rowId: 'r_3' }, { questionId: 'contacts', rowId: 'r_1' }])
    expect(result.rows.map(row => row.ordinal)).toEqual([1, 2])
  })
  test('ordinary groups stay transparent and direct fields precede nested entry groups', () => {
    const definition = single([repeat('contacts'), text('notice'), text('name')], ['contacts'], [
      { id: 'ordinary', title: title('Static context'), questionIds: ['notice'], groups: [group('details', 'contacts', ['name'])] },
    ])
    const result = inspect(definition, { contacts: rows('r_1') })
    expect(result.pages[0]?.nodes.map(node => node.kind)).toEqual(['repeat-source', 'field', 'entry'])
    expect(leaves(result.pages[0]?.nodes ?? [])).toEqual(['contacts', 'notice', 'name@r_1'])
  })
  test('independent local r_1 sources retain distinct owner keys, actions and canonical removal', () => {
    const definition = single([repeat('left'), repeat('right'), text('leftName'), text('rightName')], ['left', 'right'], [group('leftGroup', 'left', ['leftName']), group('rightGroup', 'right', ['rightName'])])
    const answers = { left: rows('r_1'), right: rows('r_1'), 'leftName@r_1': 'remove', 'rightName@r_1': ' Keep raw\n', legacy: ' residual\n' }
    const result = inspect(definition, answers)
    expect(new Set(result.rows.map(row => row.domKey)).size).toBe(2)
    const removed = removeRepeatItem({ definition, answers, questionId: 'left', rowId: 'r_1' })
    expect(removed['rightName@r_1']).toBe(answers['rightName@r_1'])
    expect(removed.right).toBe(answers.right)
    expect(removed.legacy).toBe(answers.legacy)
    expect(removed).not.toHaveProperty('leftName@r_1')
  })
  test('noncontiguous same-source groups retain literal order and one first-populated authority', () => {
    const definition = single([repeat('contacts'), text('name'), text('gap'), text('email')], ['contacts'], [group('names', 'contacts', ['name']),
      { id: 'between', title: title('Between'), questionIds: ['gap'], groups: [] }, group('emails', 'contacts', ['email'])])
    const result = inspect(definition, { contacts: rows('r_3', 'r_1') })
    expect(leaves(result.pages[0]?.nodes ?? [])).toEqual(['contacts', 'name@r_3', 'name@r_1', 'gap', 'email@r_3', 'email@r_1'])
    const wrappers = result.pages.flatMap(part => entries(part.nodes))
    expect(wrappers.map(node => node.action.kind)).toEqual(['primary', 'primary', 'continuation', 'continuation'])
    expect(wrappers[0]?.row.destination).toEqual(wrappers[2]?.row.destination)
  })
  test('page boundaries and skipped pages follow the canonical forward route', () => {
    const definition = surveySchema.parse({ schemaVersion: 6, title: title('Pages'), questions: [text('mode'), repeat('contacts'), text('name'), text('skipped'), text('notes'), text('email')], pages: [
      { id: 'first', title: title('First'), questionIds: ['mode', 'contacts'], groups: [group('names', 'contacts', ['name'])], branches: [{ when: { match: 'all', conditions: [{ questionId: 'mode', operator: 'equals', value: 'skip' }] }, destination: { kind: 'page', pageId: 'last' } }] },
      { id: 'middle', title: title('Middle'), questionIds: ['skipped'], groups: [], branches: [] },
      { id: 'last', title: title('Last'), questionIds: ['notes'], groups: [group('emails', 'contacts', ['email'])], branches: [] },
    ] })
    const result = inspect(definition, { mode: 'skip', contacts: rows('r_1') })
    expect(result.pages.map(part => part.page.id)).toEqual(['first', 'last'])
    expect(result.pages.map(part => leaves(part.nodes))).toEqual([['mode', 'contacts', 'name@r_1'], ['notes', 'email@r_1']])
    expect(result.pages[1]?.nodes[1]?.kind).toBe('entry')
    expect(result.pages.flatMap(part => entries(part.nodes)).map(node => node.action.kind)).toEqual(['primary', 'continuation'])
  })
  test('nested source instances stay scoped and preserve canonical ordinal/removal ownership', () => {
    const definition = single([repeat('teams'), text('teamName'), repeat('members'), text('email')], ['teams'], [group('teamsGroup', 'teams', ['teamName', 'members'], [group('membersGroup', 'members', ['email'])])])
    const answers = { teams: rows('r_a', 'r_b'), 'members@r_a': rows('r_9', 'r_1'), 'members@r_b': rows('r_1'), 'email@r_a@r_1': 'remove', 'email@r_b@r_1': ' Keep other parent\n' }
    const result = inspect(definition, answers)
    expect(leaves(result.pages[0]?.nodes ?? [])).toEqual(['teams', 'teamName@r_a', 'members@r_a', 'email@r_a@r_9', 'email@r_a@r_1', 'teamName@r_b', 'members@r_b', 'email@r_b@r_1'])
    expect(result.rows.some(row => row.owner.questionId === 'members@r_a' && row.owner.rowId === 'r_1')).toBe(true)
    expect(repeatInstanceOrdinals({ definition, answers, questionId: 'email@r_a@r_1' })).toEqual([1, 2])
    const removed = removeRepeatItem({ definition, answers, questionId: 'members@r_a', rowId: 'r_1' })
    expect(removed).not.toHaveProperty('email@r_a@r_1')
    expect(removed['email@r_b@r_1']).toBe(answers['email@r_b@r_1'])
  })
  test('an ancestor source reused under different parents has one full-source authority and explicit continuations', () => {
    const definition = single([repeat('contacts'), repeat('teams'), text('email')], ['contacts', 'teams'], [group('teamsGroup', 'teams', [], [group('contactsGroup', 'contacts', ['email'])])])
    const answers = { contacts: rows('r_9', 'r_1'), teams: rows('r_a', 'r_b'), 'contacts@r_b': rows('r_wrong'), 'email@r_a@r_1': 'remove', 'email@r_b@r_1': 'remove', 'email@r_b@r_9': ' keep\n' }
    const result = inspect(definition, answers), contactRows = result.rows.filter(row => row.owner.questionId === 'contacts')
    expect(contactRows.map(row => row.owner.rowId)).toEqual(['r_9', 'r_1'])
    expect(result.rows.some(row => row.owner.questionId === 'contacts@r_b')).toBe(false)
    expect(result.pages.flatMap(part => entries(part.nodes)).filter(node => node.group.repeatFor === 'contacts').map(node => node.action.kind)).toEqual(['primary', 'primary', 'continuation', 'continuation'])
    const removed = removeRepeatItem({ definition, answers, questionId: 'contacts', rowId: 'r_1' })
    expect(removed).not.toHaveProperty('email@r_a@r_1')
    expect(removed).not.toHaveProperty('email@r_b@r_1')
    expect(removed['email@r_b@r_9']).toBe(answers['email@r_b@r_9'])
    expect(removed['contacts@r_b']).toBe(answers['contacts@r_b'])
  })
  test('empty/hidden first occurrences do not steal the later nonempty action', () => {
    const hidden = { ...text('hidden'), visibleWhen: { match: 'all', conditions: [{ questionId: 'mode', operator: 'equals', value: 'show' }] } } satisfies SurveyQuestion
    const definition = single([text('mode'), repeat('contacts'), hidden, text('shown')], ['mode', 'contacts'], [group('empty', 'contacts', []), group('hiddenGroup', 'contacts', ['hidden']), group('shownGroup', 'contacts', ['shown'])])
    const result = inspect(definition, { mode: 'hide', contacts: rows('r_1'), 'hidden@r_1': ' retained hidden raw\n' })
    expect(result.pages.flatMap(part => entries(part.nodes)).map(node => node.group.id)).toEqual(['shownGroup'])
    expect(result.rows[0]?.destination.kind).toBe('entry')
  })
  test('wholly hidden and no-child rows keep their one source-owned recovery action', () => {
    const definition = single([text('mode'), repeat('contacts'), text('hidden')], ['mode', 'contacts'], [{ ...group('hiddenGroup', 'contacts', ['hidden']), visibleWhen: { match: 'all', conditions: [{ questionId: 'mode', operator: 'equals', value: 'show' }] } }])
    const result = inspect(definition, { mode: 'hide', contacts: rows('r_1') })
    expect(result.pages.flatMap(part => entries(part.nodes))).toEqual([])
    expect(result.rows[0]?.destination).toEqual({ kind: 'source-row', key: result.rows[0]?.domKey })
    const noGroups = single([repeat('contacts')], ['contacts'], [])
    expect(inspect(noGroups, { contacts: rows('r_1') }).rows[0]?.destination.kind).toBe('source-row')
  })
  test('six valid rows over configured max5 remain six source actions until canonical removal restores child groups', () => {
    const definition = single([repeat('contacts', 5), text('name')], ['contacts'], [group('names', 'contacts', ['name'])])
    const answers = { contacts: rows('r_1', 'r_2', 'r_3', 'r_4', 'r_5', 'r_6'), 'name@r_1': 'remove', 'name@r_6': ' keep raw\n', legacy: ' untouched\n' }
    const result = inspect(definition, answers)
    expect(result.rows).toHaveLength(6)
    expect(result.rows.every(row => row.destination.kind === 'source-row')).toBe(true)
    expect(leaves(result.pages[0]?.nodes ?? [])).toEqual(['contacts'])
    const next = removeRepeatItem({ definition, answers, questionId: 'contacts', rowId: 'r_1' })
    expect(next['name@r_6']).toBe(answers['name@r_6'])
    expect(next.legacy).toBe(answers.legacy)
    expect(inspect(definition, next).rows.every(row => row.destination.kind === 'entry')).toBe(true)
  })
  test('ordinary lists retain source inputs/actions while dependent groups only continue them', () => {
    const list = { id: 'items', type: 'list', label: title('Items'), required: false, maxItems: 5 } satisfies SurveyQuestion
    const definition = single([list, text('detail')], ['items'], [group('details', 'items', ['detail'])])
    const answers = { items: JSON.stringify([{ id: 'r_3', value: ' Raw list\n' }, { id: 'r_1', value: 'Second' }]) }
    const result = inspect(definition, answers)
    expect(result.rows.map(row => row.destination.kind)).toEqual(['source-row', 'source-row'])
    expect(result.rows.map(row => `${row.owner.questionId}-${row.owner.rowId}`)).toEqual(['items-r_3', 'items-r_1'])
    expect(result.rows[0]?.value).toBe(' Raw list\n')
    expect(result.pages.flatMap(part => entries(part.nodes)).map(node => node.action.kind)).toEqual(['continuation', 'continuation'])
  })
  test('conditional one/two leaves keep the same occurrence tag/key and surviving full question identity', () => {
    const optional = { ...text('optional'), visibleWhen: { match: 'all', conditions: [{ questionId: 'mode', operator: 'equals', value: 'show' }] } } satisfies SurveyQuestion
    const definition = single([text('mode'), repeat('contacts'), text('name'), optional], ['mode', 'contacts'], [group('details', 'contacts', ['name', 'optional'])])
    const shown = inspect(definition, { mode: 'show', contacts: rows('r_1') }), hidden = inspect(definition, { mode: 'hide', contacts: rows('r_1') })
    const first = shown.pages.flatMap(part => entries(part.nodes))[0], second = hidden.pages.flatMap(part => entries(part.nodes))[0]
    expect(first?.kind).toBe(second?.kind)
    expect(first?.key).toBe(second?.key)
    expect(leaves(second?.children ?? [])).toEqual(['name@r_1'])
    expect(first?.row.domKey).toBe(second?.row.domKey)
  })
  test('row reordering changes ordinals, not opaque occurrence/action keys', () => {
    const definition = single([repeat('contacts'), text('name')], ['contacts'], [group('details', 'contacts', ['name'])])
    const first = inspect(definition, { contacts: rows('r_3', 'r_1') }), second = inspect(definition, { contacts: rows('r_1', 'r_3') })
    expect(first.rows[0]?.domKey).toBe(second.rows[1]?.domKey)
    expect(first.rows[0]?.destination).toEqual(second.rows[1]?.destination)
    expect(first.rows[0]?.ordinal).toBe(1)
    expect(second.rows[1]?.ordinal).toBe(2)
  })
  test('invalid/duplicate lists stay empty and independent form projections retain no global state', () => {
    const definition = single([repeat('contacts'), text('name')], ['contacts'], [group('details', 'contacts', ['name'])])
    for (const raw of ['not JSON', rows('r_1', 'r_1'), '']) expect(inspect(definition, { contacts: raw }).rows).toEqual([])
    const firstAnswers = { contacts: rows('r_1', 'r_2'), 'name@r_1': ' Form one\n' }, secondAnswers = { contacts: rows('r_1'), 'name@r_1': ' Form two\n' }
    const first = inspect(definition, firstAnswers), second = inspect(definition, secondAnswers)
    expect(first.rows.map(row => row.owner.rowId)).toEqual(['r_1', 'r_2'])
    expect(second.rows.map(row => row.owner.rowId)).toEqual(['r_1'])
    expect(first).toEqual(projectEntryLayout({ definition, answers: firstAnswers }))
  })
})

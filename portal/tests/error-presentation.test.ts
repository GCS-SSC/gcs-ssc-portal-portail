import { describe, expect, test } from 'bun:test'
import { projectLocalErrors } from '../app/survey/error-presentation'
import type { ControlBinding, ControlObservation, GroupObservation, QuestionProblem } from '../app/survey/error-presentation'
import { demoFinancialConfig, emptyForecastAnswer, emptyClaimAnswer, readClaimAnswer, financialIssues, financialPeriods, fieldRuleFeedback, formDefinition, presentFinancialMessage } from '../app/survey'
import type { ClaimQuestion, FinancialIssue, ForecastQuestion } from '../app/survey'

const label = { en: 'Forecast', fr: 'Prévisions' }
const forecast: ForecastQuestion = { id: 'outlook', type: 'forecast', label, required: true, config: demoFinancialConfig() }
const claim: ClaimQuestion = { ...forecast, id: 'expenses', type: 'claim' }
function financialProblem(question: ClaimQuestion | ForecastQuestion, raw: string): QuestionProblem {
  const feedback = fieldRuleFeedback(formDefinition(question.label, [question]), { [question.id]: raw })[question.id]
  return { question: question.id, label: question.label.en, kind: 'financial', code: 'rule', feedback,
    message: feedback?.source.kind === 'financial' ? presentFinancialMessage({ issue: feedback.source.issue, locale: 'en', currency: question.config.currency }) : feedback?.message ?? 'Complete this answer.',
    raw, configuration: JSON.stringify(question.config), groupMembers: [] }
}
function group(question: ClaimQuestion | ForecastQuestion, raw: string, issues = financialIssues(question, raw)): GroupObservation {
  return { target: `${question.id}-group`, members: [question.id], binding: { kind: 'financial', question: question.id,
    label: question.label.en, raw, configuration: JSON.stringify(question.config), issues, currency: question.config.currency } }
}
function control(binding: Extract<ControlBinding, { kind: 'financial' }>, target = JSON.stringify(binding.identity), text = 'Amount (CAD)'): ControlObservation {
  return { target, question: binding.identity.question, label: text, message: binding.projection.message, binding }
}
function cells(question: ForecastQuestion, raw: string, onlyInvalid = true): ControlObservation[] {
  const issues = financialIssues(question, raw), periods = financialPeriods(question.config)
  return question.config.categories.flatMap(category => category.subsections.flatMap((subsection, rowIndex) => periods.flatMap((period, index) => {
    const matching = issues.filter(issue => issue.path === `rows.${rowIndex}.amounts.${index}`)
    const local = matching.filter(issue => issue.code === 'required' || issue.code === 'money')
    if (onlyInvalid && !local.length) return []
    const message = local[0] ? presentFinancialMessage({ issue: local[0], locale: 'en', currency: question.config.currency }) : ''
    return [control({ kind: 'financial', identity: { kind: 'forecast', question: question.id, category: category.id,
      subsection: subsection.id, cadence: question.config.cadence === 'quarterly' ? 'quarterly' : 'monthly', period },
      raw, configuration: JSON.stringify(question.config), context: [subsection.label.en], budget: { key: `${category.id}:${subsection.id}`, label: subsection.label.en },
      projection: { message, local, matching } }, undefined, `${period} (CAD)`)]
  })))
}
const present = (problems: readonly QuestionProblem[], controls: readonly ControlObservation[] = [], groups: readonly GroupObservation[] = []) => projectLocalErrors({ problems, controls, groups, locale: 'en' })
const ordinary = (question: string): QuestionProblem => ({ question, label: question, kind: 'ordinary', code: 'email', message: 'Correct this email.',
  feedback: undefined, raw: 'bad', configuration: '', groupMembers: [] })
function claimControls(question: ClaimQuestion, raw: string): ControlObservation[] {
  const issues = financialIssues(question, raw)
  return (readClaimAnswer(raw)?.rows ?? []).flatMap((row, index) => {
    const fields = [
      { part: 'budget', paths: [`rows.${index}.categoryId`, `rows.${index}.subsectionId`], label: 'Budget combination' },
      { part: 'description', paths: [`rows.${index}.description`], label: 'Expense description' },
      { part: 'amount', paths: [`rows.${index}.amount`], label: 'Amount (CAD)' },
    ] as const
    return fields.flatMap(field => {
      const matching = issues.filter(issue => field.paths.some(path => path === issue.path))
      const local = matching.filter(issue => ['required', 'money', 'negative', 'choice'].includes(issue.code))
      if (!local[0]) return []
      return [control({ kind: 'financial', identity: { kind: 'claim-row', question: question.id, row: row.id, part: field.part },
        raw, configuration: JSON.stringify(question.config), context: ['Choose a budget', `Expense ${index + 1}`, 'April – June 2026'],
        budget: { key: JSON.stringify([row.categoryId, row.subsectionId]), label: 'Choose a budget' },
        projection: { message: presentFinancialMessage({ issue: local[0], locale: 'en', currency: question.config.currency }), local, matching } }, undefined, field.label)]
    })
  })
}

describe('local error destinations and complete source coverage', () => {
  test('healthy ordinary group owner and absent provenance never select its host or a related repeat', () => {
    const feedback = fieldRuleFeedback(formDefinition(label, [
      { id: 'member', type: 'text', required: false, label, maxLength: 100 },
      { id: 'owner', type: 'text', required: false, label, maxLength: 100, rules: [{ kind: 'group', mode: 'all', questionIds: ['member', 'owner'] }] },
    ]), { owner: 'Valid owner', member: '' }).owner
    const problem: QuestionProblem = { ...ordinary('owner'), code: 'rule', message: feedback?.message ?? '', feedback, groupMembers: ['member', 'owner'] }
    const owner: ControlObservation = { target: 'healthy-owner', question: 'owner', label: 'Owner', message: problem.message, binding: { kind: 'ordinary', question: 'owner' } }
    const related: GroupObservation = { target: 'contacts', members: ['contacts'], binding: { kind: 'group', question: 'contacts', label: 'Contacts' } }
    expect(present([problem], [owner], [related]).entries[0]?.target).toEqual({ kind: 'heading' })
    expect(present([{ ...problem, feedback: undefined }], [owner], [related]).entries[0]?.target).toEqual({ kind: 'heading' })
    const enclosing = { ...related, members: ['owner', 'member'] }
    expect(present([problem], [owner], [enclosing]).entries[0]?.target).toEqual({ kind: 'group', key: 'contacts' })
  })
  test('full nested keys, visual order, clearing, removal and unsupported targets remain distinct', () => {
    const keys = ['email@r_1@r_2', 'email@r_12', 'email@r_1']
    const controls = keys.map(question => ({ target: question, question, label: question, message: 'Correct this email.', binding: { kind: 'ordinary', question } satisfies ControlBinding }))
    const entries = present(keys.map(ordinary), controls.slice().reverse()).entries
    expect(entries.map(entry => entry.question)).toEqual(keys)
    expect(entries.map(entry => entry.target)).toEqual(keys.map(key => ({ kind: 'control', key })))
    expect(present([], controls).entries).toEqual([])
    expect(present([ordinary(keys[0]!)], [{ ...controls[0]!, message: '' }]).entries[0]?.target).toEqual({ kind: 'heading' })
    expect(present([{ ...ordinary('date'), kind: 'unsupported' }], controls).entries[0]?.target).toEqual({ kind: 'heading' })
    expect(present([{ ...ordinary('unknown@r_7'), kind: 'unsupported', code: 'unknown' }]).entries).toHaveLength(1)
    const repeat: GroupObservation = { target: 'repeat', members: ['contacts'], binding: { kind: 'group', question: 'contacts', label: 'Contacts' } }
    expect(present([{ ...ordinary('contacts'), kind: 'group', code: 'required' }], controls, [repeat]).entries[0]?.target).toEqual({ kind: 'group', key: 'repeat' })
  })
  test('24 serialized blanks keep 24 cell links and two budgets; raw empty stays composite', () => {
    const raw = JSON.stringify(emptyForecastAnswer(forecast.config)), problem = financialProblem(forecast, raw)
    const child = group(forecast, raw)
    expect(problem.feedback?.source.kind).toBe('financial')
    if (problem.feedback?.source.kind === 'financial' && child.binding.kind === 'financial') expect(problem.feedback.source.issue).not.toBe(child.binding.issues[0])
    const output = present([problem], cells(forecast, raw), [child])
    expect(output.entries).toHaveLength(24)
    expect(output.blocks).toHaveLength(2)
    expect(output.entries.every(entry => entry.target.kind === 'control')).toBe(true)
    expect(output.entries.reduce((count, entry) => count + entry.causes.length, 0)).toBe(24)
    expect(present([financialProblem(forecast, '')], [], [group(forecast, '')]).entries.map(entry => entry.target)).toEqual([{ kind: 'group', key: 'outlook-group' }])
  })
  test.each(['monthly', 'quarterly'] as const)('%s keeps configured period identities and the sole distant correction', cadence => {
    const question: ForecastQuestion = { ...forecast, config: demoFinancialConfig(cadence) }, answer = emptyForecastAnswer(question.config)
    for (const row of answer.rows) row.amounts.fill('0')
    const index = cadence === 'monthly' ? 7 : 2
    answer.rows[1]!.amounts[index] = ''
    const raw = JSON.stringify(answer), output = present([financialProblem(question, raw)], cells(question, raw), [group(question, raw)])
    expect(output.entries).toHaveLength(1)
    expect(output.entries[0]?.period?.value).toBe(cadence === 'monthly' ? '2026-11' : '2026-10')
    expect(output.entries[0]?.period?.cadence).toBe(cadence)
    expect(output.entries[0]?.target.kind).toBe('control')
  })
  test('distinct corrections sharing one budget Select retain both causes and stable row identity', () => {
    const row = { id: 'r_7', categoryId: 'unknown', subsectionId: '', description: 'Expense', amount: '0' }
    const raw = JSON.stringify({ ...emptyClaimAnswer(), rows: [row] }), all = financialIssues(claim, raw)
    const matching = all.filter(issue => ['rows.0.categoryId', 'rows.0.subsectionId'].includes(issue.path))
    expect(matching.map(issue => issue.code)).toEqual(['choice', 'required'])
    const message = presentFinancialMessage({ issue: matching[0]!, locale: 'en', currency: 'CAD' })
    const binding: Extract<ControlBinding, { kind: 'financial' }> = { kind: 'financial', identity: { kind: 'claim-row', question: claim.id, row: row.id, part: 'budget' },
      raw, configuration: JSON.stringify(claim.config), context: ['Expense 1'], budget: { key: 'unknown:', label: 'Choose a budget' }, projection: { message, matching, local: matching } }
    const output = present([financialProblem(claim, raw)], [control(binding)], [group(claim, raw)])
    expect(output.entries).toHaveLength(2)
    expect(new Set(output.entries.map(entry => JSON.stringify(entry.target))).size).toBe(1)
    expect(output.entries.map(entry => entry.message)).toEqual(['Choose an allowed category and subsection.', 'Complete this value.'])
    const preceding = { ...row, id: 'r_1', categoryId: 'delivery', subsectionId: 'staff' }
    const before = JSON.stringify({ ...emptyClaimAnswer(), rows: [preceding, row] })
    const beforeIssues = financialIssues(claim, before).filter(issue => ['rows.1.categoryId', 'rows.1.subsectionId'].includes(issue.path))
    const earlierBinding = { ...binding, raw: before, projection: { message, matching: beforeIssues, local: beforeIssues } }
    expect(present([financialProblem(claim, before)], [control(earlierBinding)], [group(claim, before)]).entries[0]?.target).toEqual(output.entries[0]?.target)
  })
  test('aggregate and unmapped issues never target healthy amounts; unmatched baseline survives', () => {
    const answer = { ...emptyClaimAnswer(), rows: [{ id: 'r_7', categoryId: 'delivery', subsectionId: 'staff', description: 'Expense', amount: '60000.01' }] }
    const raw = JSON.stringify(answer), issues = financialIssues(claim, raw)
    const healthy = control({ kind: 'financial', identity: { kind: 'claim-row', question: claim.id, row: 'r_7', part: 'amount' }, raw,
      configuration: JSON.stringify(claim.config), context: ['Staff costs'], budget: { key: 'delivery:staff', label: 'Staff costs' }, projection: { message: '', local: [], matching: issues } })
    const output = present([financialProblem(claim, raw)], [healthy], [group(claim, raw)])
    expect(output.entries.every(entry => entry.target.kind === 'group')).toBe(true)
    expect(output.entries[0]?.context).toEqual(['Staff costs'])
    const unavailable: FinancialIssue[] = [{ path: 'rows.0.claimDate', code: 'date' }, { path: 'unexpected', code: 'structure' }]
    const problem = financialProblem(claim, raw)
    const residual = present([problem], [], [group(claim, raw, unavailable)])
    expect(residual.entries).toHaveLength(3)
    expect(residual.entries.every(entry => entry.target.kind === 'group')).toBe(true)
    expect(present([problem], [healthy], [group(claim, 'stale')]).entries[0]?.target).toEqual({ kind: 'heading' })
    const conditional = { ...problem, raw: '', message: 'Complete this value.', feedback: { message: 'Complete this value.', source: { kind: 'financial', issue: { path: '', code: 'required' } } } satisfies QuestionProblem['feedback'] }
    expect(present([conditional], [], [group(claim, '', [])]).entries).toHaveLength(1)
    expect(present([conditional], [], [group(claim, '', [])]).entries[0]?.target).toEqual({ kind: 'group', key: 'expenses-group' })
    expect(present([conditional], [], [group(claim, '', [])]).entries[0]?.message).toBe('Complete this value.')
  })
})

describe('semantic financial correction blocks', () => {
  const row = { id: 'r_7', categoryId: 'unknown', subsectionId: '', description: '', amount: 'oops' }
  const raw = JSON.stringify({ ...emptyClaimAnswer(), rows: [row] })
  test('one Claim row shares context while retaining four corrections, two Budget messages and every original entry', () => {
    const output = present([financialProblem(claim, raw)], claimControls(claim, raw), [group(claim, raw)])
    expect(output.entries).toHaveLength(4)
    expect(output.blocks).toHaveLength(1)
    expect(output.blocks[0]?.kind).toBe('claim-row')
    expect(output.blocks[0]?.entries).toEqual(output.entries)
    expect(output.blocks[0]?.entries.every((entry, index) => entry === output.entries[index])).toBe(true)
    expect(output.entries.map(entry => entry.causes.length)).toEqual([1, 1, 1, 1])
    expect(output.entries[0]?.target).toEqual(output.entries[1]?.target)
    expect(output.entries[0]?.key).not.toBe(output.entries[1]?.key)
    expect(output.entries.map(entry => entry.message)).toEqual(['Choose an allowed category and subsection.', 'Complete this value.', 'Complete this value.', 'Enter an amount with at most two decimal places.'])
  })
  test('semantic question and row identities separate identical labels and translated context', () => {
    const other = { ...claim, id: 'otherExpenses' }, rows = JSON.stringify({ ...emptyClaimAnswer(), rows: [row, { ...row, id: 'r_8' }] })
    const controls = claimControls(claim, rows).map(item => ({ ...item, binding: item.binding.kind === 'financial' ? { ...item.binding, context: ['Même contexte'] } : item.binding }))
    const output = present([financialProblem(claim, rows), financialProblem(other, raw)], [...controls, ...claimControls(other, raw)], [group(claim, rows), group(other, raw)])
    expect(output.blocks.map(block => block.kind === 'claim-row' ? block.identity : null)).toEqual([
      { question: claim.id, row: 'r_7' }, { question: claim.id, row: 'r_8' }, { question: other.id, row: 'r_7' },
    ])
    expect(output.blocks.flatMap(block => block.entries)).toEqual(output.entries)
  })
  test('exact context mismatch splits the caption after matching semantic row identity', () => {
    const controls = claimControls(claim, raw).map((item, index) => ({ ...item, binding: item.binding.kind === 'financial'
      ? { ...item.binding, context: [index === 0 ? 'Dépense 1' : 'Dépense modifiée'] } : item.binding }))
    const output = present([financialProblem(claim, raw)], controls, [group(claim, raw)])
    expect(output.blocks.map(block => block.entries.length)).toEqual([2, 2])
    expect(output.entries).toHaveLength(4)
  })
  test('mismatched binding and current question cannot share a caption across QuestionProblems', () => {
    const other = { ...claim, id: 'otherExpenses' }
    const mismatched = claimControls(other, raw).map(item => ({ ...item, binding: item.binding.kind === 'financial'
      ? { ...item.binding, identity: { ...item.binding.identity, question: claim.id } } : item.binding }))
    const output = present([financialProblem(claim, raw), financialProblem(other, raw)], [...claimControls(claim, raw), ...mismatched], [group(claim, raw), group(other, raw)])
    expect(output.entries).toHaveLength(8)
    expect(output.blocks.every(block => new Set(block.entries.map(entry => entry.question)).size === 1)).toBe(true)
    expect(output.blocks.flatMap(block => block.entries)).toEqual(output.entries)
  })
  test('nonadjacent same-row corrections remain in their original places', () => {
    const rows = JSON.stringify({ ...emptyClaimAnswer(), rows: [row, { ...row, id: 'r_8' }] })
    const controls = claimControls(claim, rows)
    const reordered = [controls[0]!, ...controls.slice(3), ...controls.slice(1, 3)]
    const output = present([financialProblem(claim, rows)], reordered, [group(claim, rows)])
    expect(output.blocks.map(block => block.kind === 'claim-row' ? block.identity.row : null)).toEqual(['r_7', 'r_8', 'r_7'])
    expect(output.blocks.map(block => block.entries.length)).toEqual([2, 4, 2])
    expect(output.blocks.flatMap(block => block.entries).every((entry, index) => entry === output.entries[index])).toBe(true)
  })
  test('lone Claim correction retains its complete entry and independent message', () => {
    const one = JSON.stringify({ ...emptyClaimAnswer(), rows: [{ ...row, categoryId: 'delivery', subsectionId: 'staff', description: 'Expense', amount: '' }] })
    const output = present([financialProblem(claim, one)], claimControls(claim, one), [group(claim, one)])
    expect(output.entries).toHaveLength(1)
    expect(output.blocks[0]?.entries[0]).toBe(output.entries[0])
    expect(output.entries[0]?.label).toBe('Amount (CAD)')
  })
  test.each(['monthly', 'quarterly'] as const)('singleton %s Forecast stays flat; only adjacent matching periods share a block', cadence => {
    const question: ForecastQuestion = { ...forecast, config: demoFinancialConfig(cadence) }, answer = emptyForecastAnswer(question.config)
    for (const row of answer.rows) row.amounts.fill('0')
    answer.rows[1]!.amounts[0] = 'oops'
    const one = JSON.stringify(answer), singleton = present([financialProblem(question, one)], cells(question, one), [group(question, one)])
    expect(singleton.blocks.map(block => block.kind)).toEqual(['single'])
    expect(singleton.blocks[0]?.entries[0]).toBe(singleton.entries[0])
    answer.rows[0]!.amounts[0] = ''; answer.rows[0]!.amounts[1] = 'oops'; answer.rows[0]!.amounts[2] = 'oops'
    const mixed = JSON.stringify(answer), output = present([financialProblem(question, mixed)], cells(question, mixed), [group(question, mixed)])
    expect(output.blocks.map(block => block.entries.length)).toEqual([1, 2, 1])
    expect(output.blocks.map(block => block.kind)).toEqual(['single', 'periods', 'single'])
    expect(output.blocks.flatMap(block => block.entries)).toEqual(output.entries)
  })
})

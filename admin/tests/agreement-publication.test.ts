import { expect, test } from 'bun:test'
import { addFormField } from '@gcs-ssc-portal-portail/forms'
import { agreementDraft, agreementLibrary, removedSelections } from '../app/domain/agreementPublication'
import { contextRevision, publicationEntry } from '../app/domain/production'
import { activity, financialForm, sourceConfig } from './fixtures/forms'

const ordinary = { formId: '55', revision: 1, definition: activity }
const distributed = { ...ordinary, formId: '56', otherForm: { maxRuns: 3, category: { id: '61', title: activity.title } } }
const year = { fiscalYearId: '17', balance: sourceConfig('quarterly'), lines: [] }
const context = {
  kind: 'agreement', title: activity.title, streamId: '88', financial: [year],
  opensAt: '2026-01-01T00:00:00Z', closesAt: '2027-01-01T00:00:00Z',
}
const before = { ...ordinary, formId: '57', revision: 2 }
const after = { ...ordinary, formId: '58' }
const head = publicationEntry.parse({
  publicationId: '82', sequence: 2, publishedAt: '2026-01-15T12:00:00.000Z',
  payload: {
    contextId: '10', organizationId: '11', contextRevision: 1, context,
    bundles: [
      { subject: 'agreement', forms: [before, ordinary, distributed] },
      { subject: 'forecast', forms: [before, { formId: 'agreement-forecast', revision: 1, definition: financialForm }, after] },
    ],
  },
})

test('publication readback retains distribution limits and the issued budget identity', () => {
  expect(head.payload.bundles[0]?.forms[2]).toEqual(distributed)
  expect(head.payload.context).toMatchObject({ financial: [{ fiscalYearId: '17' }] })
})

const record = contextRevision.parse({ contextId: '10', revision: 3, context })
const earlier = { ...head, sequence: 1, publicationId: '81', payload: { ...head.payload, bundles: [] } }
const retired = { ...earlier, sequence: 3, payload: { ...earlier.payload, retired: true } }

test('only the ordinary questionnaire can be pinned when financial forms share its title', () => {
  const financial = { formId: '75', revision: 3, definition: { ...financialForm, title: activity.title } }
  const options = { definition: activity, nextQuestionSequence: 7, financialConfig: year.balance }
  const claim = { formId: '76', revision: 1, definition: addFormField({ ...options, type: 'claim' }).definition }
  const forecast = { formId: '77', revision: 1, definition: addFormField({ ...options, type: 'forecast' }).definition }
  expect(agreementLibrary([claim, ordinary, forecast, financial, before])).toEqual({
    questionnaires: [ordinary, before], editOnly: [claim, forecast, financial],
  })
  expect(agreementLibrary([ordinary])).toEqual({ questionnaires: [ordinary], editOnly: [] })
  expect(agreementLibrary([])).toEqual({ questionnaires: [], editOnly: [] })
})

test('only the selected active agreement head supplies editable pins, budget and cadence', () => {
  const draft = agreementDraft(record, '11', [head, earlier])
  expect(draft.expectedHead).toBe('82')
  expect(draft.pins.agreement).toEqual([before, ordinary])
  expect(draft.distributed).toEqual([distributed])
  expect(draft.pins.forecast).toEqual([{ ...before, beforeAmounts: true }, { ...after, beforeAmounts: false }])
  expect(draft.years).toEqual({ claim: '', forecast: '17' })
  expect(draft.forecastCadence).toBe('quarterly')
  for (const empty of [
    agreementDraft(record, '', [head]), agreementDraft(record, '12', [head]),
    agreementDraft({ ...record, contextId: '99' }, '11', [head]), agreementDraft(record, '11', [head, retired]),
  ]) {
    expect(empty.expectedHead).toBeNull()
    expect(empty.pins).toEqual({ agreement: [], claim: [], forecast: [] })
    expect(empty.distributed).toEqual([])
    expect(empty.years).toEqual({ claim: '', forecast: '' })
    expect(empty.forecastCadence).toBe('monthly')
  }
})

test('a different budget for the same period cannot silently replace an issued year', () => {
  const reconfigured = { ...context, financial: [{ ...year, fiscalYearId: '19' }] }
  const draft = agreementDraft(contextRevision.parse({ ...record, context: reconfigured }), '11', [head])
  expect(draft.years.forecast).toBeNull()
  expect(draft.pins.forecast.map(pin => pin.revision)).toEqual([2, 1])
  expect(draft.forecastCadence).toBe('quarterly')
  expect(removedSelections(draft, draft.pins, draft.years)).toEqual([])
  expect(removedSelections(draft, draft.pins, { claim: '', forecast: '' })).toMatchObject([
    { subject: 'forecast', period: '2026-04', fiscalYearId: '17' },
    { subject: 'forecast', form: before }, { subject: 'forecast', form: after },
  ])
})

test('review identifies removed revisions in their subject, excluding reordered and distributed pins', () => {
  const draft = agreementDraft(record, '11', [head])
  const pins = { ...draft.pins, agreement: [ordinary, before] }
  expect(removedSelections(draft, pins, draft.years)).toEqual([])
  const updated = { ...pins, agreement: [{ ...ordinary, revision: 2 }, before], forecast: pins.forecast.slice(1) }
  expect(removedSelections(draft, updated, draft.years)).toMatchObject([
    { subject: 'agreement', form: ordinary }, { subject: 'forecast', form: before },
  ])
})

test('Claim and Forecast retain separate issued budgets and independent placement', () => {
  const balance = { ...year.balance, periodStart: '2027-04' }
  const financial = [year, { ...year, fiscalYearId: '20', balance }]
  const definition = { ...financialForm, questions: financialForm.questions.map(question =>
    question.type === 'claim' ? { ...question, config: balance } : question) }
  const claim = { subject: 'claim', forms: [after, { formId: 'agreement-claim', revision: 1, definition }, before] }
  const published = publicationEntry.parse({
    ...head, payload: { ...head.payload, context: { ...context, financial }, bundles: [...head.payload.bundles, claim] },
  })
  const draft = agreementDraft(contextRevision.parse({ ...record, context: { ...context, financial } }), '11', [published])
  expect(draft.years).toEqual({ claim: '20', forecast: '17' })
  expect(draft.pins.claim).toEqual([{ ...after, beforeAmounts: true }, { ...before, beforeAmounts: false }])
  expect(draft.pins.forecast).toEqual([{ ...before, beforeAmounts: true }, { ...after, beforeAmounts: false }])
  expect(removedSelections(draft, draft.pins, { claim: '17', forecast: '17' })).toEqual([{ subject: 'claim', period: '2027-04', fiscalYearId: '20' }])
  const noBudget = agreementDraft(contextRevision.parse({ ...record, context: { ...context, financial: [] } }), '11', [published])
  expect(noBudget.years).toEqual({ claim: null, forecast: null })
  expect(noBudget.pins).toEqual(draft.pins)
})

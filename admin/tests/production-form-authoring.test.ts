import { expect, test } from 'bun:test'
import { addFormField, createFinancialConfig, createFormDefinition, validateDefinition } from '../app/domain/forms'
import { agencyRecords } from '../app/domain/production'

test('production financial fields use the selected agreement snapshot and keep detached stable identities', () => {
  const balance = {
    ...createFinancialConfig({ scope: 'all', cadence: 'monthly', balanceEnforcement: 'mandatory' }),
    agreementValue: '999999.99',
  }
  const result = addFormField({
    definition: createFormDefinition(),
    nextQuestionSequence: 2,
    type: 'forecast',
    financialConfig: balance,
    makeQuestionId: () => 'q_4a92c66b-7600-42d6-8c08-f15368a7d0c2',
  })
  const field = result.definition.questions.find(question => question.id === result.questionId)
  expect(field?.type).toBe('forecast')
  if (field?.type !== 'forecast') throw new Error('Expected a Forecast field.')
  expect(field.config).toEqual(balance)
  expect(field.config).not.toBe(balance)
  expect(validateDefinition(result.definition, null).kind).toBe('valid')
  expect(validateDefinition(result.definition).kind).toBe('invalid')
})

test('production publication readback retains the saved pin independently of the latest editable form', () => {
  const snapshot = createFormDefinition()
  const input = {
    contexts: [], hasMoreContexts: false, selectedContext: null, links: [], organizations: [],
    forms: [{ formId: 'application-form', revision: 3, definition: createFormDefinition() }],
    publications: [{
      publicationId: 'application-publication', sequence: 1, deliveredAt: null,
      payload: {
        link: { id: 'link-2', revision: 2, contextId: 'opportunity-1', organizationId: 'org-1', proponentId: 'proponent-1', connectionId: null, active: true },
        contextRevision: 4,
        bundles: [{ subject: 'application', forms: [{ formId: 'application-form', revision: 2, definition: snapshot }] }],
      },
    }],
  }
  const records = agencyRecords.parse(input)
  expect(records.publications[0]?.payload.bundles[0]?.forms[0]?.revision).toBe(2)
  expect(records.forms[0]?.revision).toBe(3)
})

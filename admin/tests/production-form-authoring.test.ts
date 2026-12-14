import { expect, test } from 'bun:test'
import { addFormField, createFormDefinition, validateDefinition } from '@gcs-ssc-portal-portail/forms'
import { sourceConfig } from './fixtures/forms'
import { agencyRecords, publicationStatus } from '../app/domain/production'

test('production financial fields use the selected agreement snapshot and keep detached stable identities', () => {
  const balance = {
    ...sourceConfig('monthly'),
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
  expect(validateDefinition(result.definition).kind).toBe('valid')
  field.config.categories = []
  expect(validateDefinition(result.definition).kind).toBe('invalid')
})

test('production publication readback retains the saved pin independently of the latest editable form', () => {
  const snapshot = createFormDefinition()
  const input = {
    contexts: [], hasMoreContexts: false, selectedContext: null, organizations: [],
    forms: [{ formId: 'application-form', revision: 3, definition: createFormDefinition() }],
    publications: [{
      publicationId: 'application-publication', sequence: 1, publishedAt: '2026-01-15T12:00:00.000Z',
      payload: {
        contextId: 'opportunity-1', organizationId: 'org-1',
        contextRevision: 4, intakePaused: false, applicationRevision: 3,
        context: { opensAt: '2026-01-01T00:00:00Z', closesAt: '2026-02-01T00:00:00Z' },
        bundles: [{ subject: 'application', forms: [{ formId: 'application-form', revision: 2, definition: snapshot }] }],
      },
    }],
  }
  const records = agencyRecords.parse(input)
  expect(records.publications[0]?.publishedAt).toBe('2026-01-15T12:00:00.000Z')
  expect(records.publications[0]?.payload.bundles[0]?.forms[0]?.revision).toBe(2)
  expect(records.publications[0]?.payload).toMatchObject({ intakePaused: false, applicationRevision: 3 })
  expect(records.forms[0]?.revision).toBe(3)
})

test('publication results confirm a committed publication and reject delivery queue states', () => {
  const record = { publicationId: 'publication-1', sequence: 1 }
  expect(publicationStatus.safeParse({ ...record, status: 'published' }).success).toBe(true)
  for (const status of ['pending', 'superseded']) {
    expect(publicationStatus.safeParse({ ...record, status }).success).toBe(false)
  }
})

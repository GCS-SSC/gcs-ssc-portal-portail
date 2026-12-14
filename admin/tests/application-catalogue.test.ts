import { expect, test } from 'bun:test'
import { addFormField, createFormDefinition, designerSurveySchema, validateDefinition, wordLimits } from '@gcs-ssc-portal-portail/forms'
import { committedQuestionnaire, previewAvailable, questionnaireReady, resolveQuestionnaires, workingQuestionnaire } from '../app/domain/applicationBuilder'
import { formRevision } from '../app/domain/production'

function applicationCatalogue() {
  const title = { en: 'Details', fr: 'Détails' }
  const when = { match: 'all', conditions: [{ questionId: 'amount', operator: 'greaterThan', value: '0' }] }
  const field = { required: false, label: title }
  const definition = designerSurveySchema.parse({
    ...createFormDefinition(),
    questions: [
      { ...field, id: 'amount', type: 'currency', currency: 'CAD', rules: [{ kind: 'precision', decimalPlaces: 2, message: title }] },
      { ...field, id: 'location', type: 'address', visibleWhen: when },
      { ...field, id: 'person', type: 'contact', rules: [{ kind: 'required', when }] },
      { ...field, id: 'confirm', type: 'attestation' },
    ],
    pages: [
      { id: 'details', title, questionIds: ['amount'], groups: [
        { id: 'detailsGroup', title, visibleWhen: when, questionIds: ['location'], groups: [
          { id: 'contacts', title, questionIds: ['person'], groups: [] },
        ] },
      ], branches: [{ when, destination: { kind: 'page', pageId: 'agreement' } }], next: { kind: 'end', message: title } },
      { id: 'agreement', title, questionIds: ['confirm'], groups: [], branches: [] },
    ],
  })
  return addFormField({ definition, nextQuestionSequence: 1, type: 'repeat' }).definition
}

test('application drafts, saved revisions and previews retain rules, repeats, grouped visibility and exits', () => {
  const definition = applicationCatalogue()
  const draft = workingQuestionnaire.parse({ formId: '1', definition })
  expect(draft.definition).toEqual(definition)
  expect(validateDefinition(definition).kind).toBe('valid')
  expect(questionnaireReady(definition)).toBe(true)
  const pin = { formId: '1', revision: 1 }
  const saved = formRevision.parse({ ...pin, definition })
  expect(committedQuestionnaire(draft, [], [saved])).toEqual(pin)
  const forms = resolveQuestionnaires([pin], {
    forms: [{ ...saved, revision: 2, definition: createFormDefinition() }], pinnedForms: [saved], publications: [],
  })
  expect(forms[0]?.definition).toEqual(definition)
  expect(previewAvailable({ forms: [pin] }, forms)).toBe(true)
})

test('generated repeated short answers have an application word limit', () => {
  expect(applicationCatalogue().questions.find(question => question.type === 'text')).toMatchObject({ wordLimit: wordLimits.text })
})

test('drafts and releases reject a missing branch destination', () => {
  const definition = applicationCatalogue()
  definition.pages[0]!.next = { kind: 'page', pageId: 'missing' }
  expect(workingQuestionnaire.safeParse({ formId: '1', definition }).success).toBe(false)
  expect(questionnaireReady(definition)).toBe(false)
})

test('opportunity working definitions exclude agreement fields and unsupported survey types', () => {
  const original = createFormDefinition()
  const unsupported = { ...original, questions: [{ id: 'q_1', type: 'list', maxItems: 3, required: true, label: original.title }] }
  expect(designerSurveySchema.safeParse(unsupported).success).toBe(true)
  expect(workingQuestionnaire.safeParse({ formId: '1', definition: unsupported }).success).toBe(false)
  for (const type of ['claim', 'forecast'] as const) {
    const { definition } = addFormField({ definition: applicationCatalogue(), nextQuestionSequence: 3, type })
    expect(designerSurveySchema.safeParse(definition).success).toBe(true)
    expect(workingQuestionnaire.safeParse({ formId: '1', definition }).success).toBe(false)
    expect(questionnaireReady(definition)).toBe(false)
  }
})

test('email and number are eligible for application drafts and release', () => {
  for (const type of ['email', 'number'] as const) {
    const original = createFormDefinition()
    const definition = { ...original, questions: [{ id: 'q_1', type, required: true, label: original.title }] }
    expect(workingQuestionnaire.safeParse({ formId: '1', definition }).success).toBe(true)
    expect(questionnaireReady(definition)).toBe(true)
  }
})

test('the extended catalogue survives opportunity draft, revision and preview boundaries', () => {
  let definition = applicationCatalogue()
  for (const type of ['email', 'number', 'table', 'activities', 'budget', 'computed'] as const)
    definition = addFormField({ definition, nextQuestionSequence: 3, type }).definition
  const draft = workingQuestionnaire.parse({ formId: '1', definition })
  const pin = { formId: '1', revision: 1 }
  const saved = formRevision.parse(JSON.parse(JSON.stringify({ ...pin, definition })))
  expect(saved.definition).toEqual(definition)
  expect(committedQuestionnaire(draft, [], [saved])).toEqual(pin)
  expect(previewAvailable({ forms: [pin] }, [saved])).toBe(true)
})

test('opportunity saves reject unanswerable grant configurations', () => {
  const { definition } = addFormField({ definition: applicationCatalogue(), nextQuestionSequence: 3, type: 'activities' })
  const activities = definition.questions.find(question => question.type === 'activities')
  if (!activities) throw new Error('Missing activities')
  activities.config.requireResponsibleParties = true
  expect(workingQuestionnaire.safeParse({ formId: '1', definition }).success).toBe(false)
  expect(questionnaireReady(definition)).toBe(false)
})

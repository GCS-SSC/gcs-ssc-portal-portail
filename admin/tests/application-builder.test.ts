import { applicationSetupCommand } from '../app/domain/applicationSetup'
import { expect, test } from 'bun:test'
import { createFormDefinition } from '@gcs-ssc-portal-portail/forms'
import { applicationDirty, committedQuestionnaire, questionnaireReady, applicationIntake, previewAvailable, resolveQuestionnaires, selectQuestionnaire, workingQuestionnaire } from '../app/domain/applicationBuilder'

import { agencyRecords } from '../app/domain/production'

const definition = createFormDefinition()
for (const question of definition.questions) if (question.type === 'text') question.wordLimit = 300
const a = { formId: '1', revision: 1 }
const b = { formId: '2', revision: 1 }
const revised = { ...a, revision: 2 }
const entry = {
  sequence: 1, publicationId: '7', publishedAt: '2026-01-01T00:00:00Z',
  payload: { organizationId: '4', contextId: '6', context: { opensAt: '2026-01-01T00:00:00Z', closesAt: '2026-02-01T00:00:00Z' }, contextRevision: 1, applicationRevision: 2, bundles: [{ subject: 'application' as const, forms: [{ ...a, definition }] }] },
}

test('a revision replaces only its own position and missing revisions never float', () => {
  expect(selectQuestionnaire(selectQuestionnaire([a], b), revised)).toEqual([revised, b])
  const records = { forms: [{ ...revised, definition }], publications: [entry] }
  expect(resolveQuestionnaires([b, a], records)).toEqual([undefined, { ...a, definition }])
})

test('empty sections survive working storage but cannot be released', () => {
  const empty = { ...definition, questions: [], pages: definition.pages.map(page => ({ ...page, questionIds: [] })) }
  expect(workingQuestionnaire.parse({ formId: '1', definition: empty }).definition).toEqual(empty)
  expect(questionnaireReady(empty)).toBe(false)
  expect(questionnaireReady(definition)).toBe(true)
})

test('an interrupted pause targets the original publication even without its history or with another active recipient', () => {
  const paused = { ...entry, sequence: 2, publicationId: 'pause-7', pausedPublicationId: '7',
    payload: { ...entry.payload, intakePaused: true } }
  const active = { ...entry, sequence: 3, publicationId: '8', payload: { ...entry.payload, organizationId: '5' } }
  const { publications } = agencyRecords.parse({
    contexts: [], selectedContext: null, hasMoreContexts: false, organizations: [], forms: [], publications: [paused, active],
  })
  const now = Date.parse(entry.payload.context.opensAt)
  const retry = { organizationId: '4', publicationId: '7', retry: true }
  expect(applicationIntake({ publications }, '6', 2, now)).toEqual({
    status: 'accepting', unavailablePause: false, pauseTargets: [retry, { organizationId: '5', publicationId: '8', retry: false }],
  })
  expect(applicationIntake({ publications: [entry, paused] }, '6', 2, now).pauseTargets).toEqual([retry])
  expect(applicationIntake({ publications }, '6', 3, now).pauseTargets).toEqual([])
  expect(applicationIntake({ publications }, '8', 2, now).pauseTargets).toEqual([])
  const retired = { ...paused, sequence: 4, payload: { ...paused.payload, retired: true } }
  expect(applicationIntake({ publications: [retired, paused] }, '6', 2, now).pauseTargets).toEqual([])
})

test('application release checks every library question even after a valid question', () => {
  const second = { ...createFormDefinition().questions[0]!, id: 'second' }
  const mixed = {
    ...definition, questions: [...definition.questions, second],
    pages: definition.pages.map(page => ({ ...page, questionIds: [...page.questionIds, second.id] })),
  }
  expect(questionnaireReady(mixed)).toBe(false)
  expect(questionnaireReady({ ...definition, pages: [] })).toBe(false)
  expect(questionnaireReady({ ...definition, pages: [...definition.pages,
    { ...definition.pages[0]!, id: 'empty', questionIds: [] }] })).toBe(false)
})

test('unpublished setup pins survive library edits without changing library selection', () => {
  const records = agencyRecords.parse({
    contexts: [], selectedContext: null, hasMoreContexts: false, organizations: [], publications: [],
    forms: [{ ...revised, definition }, { ...b, definition }], pinnedForms: [{ ...a, definition }],
  })
  expect(resolveQuestionnaires([b, a], records).map(form => form?.revision)).toEqual([1, 1])
  expect(records.forms.map(form => form.revision)).toEqual([2, 1])
})

test('recovery keeps the exact successor separate from the library head and the ordered selection', () => {
  const draft = { formId: a.formId, definition }
  const changed = { ...definition, title: { ...definition.title, fr: 'Autre titre' } }
  for (const pins of [[], [a, b]]) {
    const pin = pins.length ? revised : a
    const workingSuccessor = { ...pin, definition }
    const head = { ...pin, revision: pin.revision + 1, definition: changed }
    const records = agencyRecords.parse({
      contexts: [], selectedContext: null, hasMoreContexts: false, organizations: [], publications: [],
      forms: [head], pinnedForms: pins.map(item => ({ ...item, definition: changed })), workingSuccessor,
    })
    expect(records.forms).toEqual([head])
    expect(records.workingSuccessor).toEqual(workingSuccessor)
    const recovered = committedQuestionnaire(draft, pins, records.workingSuccessor)
    expect(recovered).toEqual(pin)
    expect(recovered && selectQuestionnaire(pins, recovered)).toEqual(pins.length ? [revised, b] : [a])
    expect(committedQuestionnaire(draft, pins, { ...workingSuccessor, definition: changed })).toBeUndefined()
    expect(committedQuestionnaire(draft, pins, { ...head, definition })).toBeUndefined()
  }
})

test('reload recovers only the exact successor of the working form', () => {
  const draft = { formId: a.formId, definition }
  const saved = { ...revised, definition }
  expect(committedQuestionnaire(draft, [a], saved)).toEqual(revised)
  expect(committedQuestionnaire(draft, [], { ...a, definition })).toEqual(a)
  const incomplete = createFormDefinition()
  expect(committedQuestionnaire({ ...draft, definition: incomplete }, [a], { ...saved, definition: incomplete })).toBeUndefined()
  const changed = { ...definition, questions: definition.questions.map(question => ({ ...question, required: !question.required })) }
  for (const other of [undefined, { ...saved, definition: changed }, { ...b, definition }, { ...a, definition }, { ...saved, revision: 3 },
    { ...saved, definition: { ...definition, title: { en: 'Other', fr: 'Autre' } } }])
    expect(committedQuestionnaire(draft, [a], other)).toBeUndefined()
})

test('a working setup requires a stable form ID before a library write', () => {
  const input = { action: 'save', expectedRevision: 0, contextRevision: 1, forms: [], acknowledged: false }
  expect(applicationSetupCommand.safeParse({ ...input, workingDefinition: { definition } }).success).toBe(false)
  expect(applicationSetupCommand.parse({ ...input, workingDefinition: { formId: '1', definition } }).workingDefinition?.formId).toBe('1')
})

test('unsaved application exits include nested edits and stop guarding after save', () => {
  const clean = { selected: '', creating: false, title: { en: '', fr: 'Nom' }, newForm: false, sections: false, checksChanged: false }
  for (const edit of [{ selected: '1' }, { creating: true }, { newForm: true }, { sections: true }, { checksChanged: true }])
    expect(applicationDirty({ ...clean, ...edit })).toBe(true)
  expect(applicationDirty(clean)).toBe(false)
})

test('the application tab distinguishes publication from availability for the selected version', () => {
  const start = Date.parse(entry.payload.context.opensAt)
  const end = Date.parse(entry.payload.context.closesAt)
  const records = { publications: [entry] }
  expect([start - 1, start, end].map(now => applicationIntake(records, '6', 2, now).status))
    .toEqual(['scheduled', 'accepting', 'closed'])
  expect(applicationIntake(records, '6', 1, start).status).toBe('unpublished')
  const paused = { ...entry, sequence: 2, payload: { ...entry.payload, intakePaused: true } }
  expect(applicationIntake({ ...records, publications: [entry, paused] }, '6', 2, start))
    .toEqual({ pauseTargets: [], status: 'paused', unavailablePause: true })
  const open = { ...entry, payload: { ...entry.payload, organizationId: 'other' } }
  expect(applicationIntake({ publications: [paused, open] }, '6', 2, start).status).toBe('accepting')
})

test('the tab and builder offer preview only for a complete saved set of questionnaires', () => {
  const form = { ...a, definition }
  expect(previewAvailable({ forms: [a] }, [form])).toBe(true)
  expect(previewAvailable({ forms: [] }, [])).toBe(false)
  expect(previewAvailable({ forms: [a, b] }, [form, undefined])).toBe(false)
  expect(previewAvailable({ forms: [a] }, [{ ...form, definition: { ...definition, pages: [] } }])).toBe(false)
  expect(previewAvailable({ forms: [a], workingDefinition: form }, [form])).toBe(false)
})

test('working questionnaires enforce references before completion', () => {
  const draft = createFormDefinition()
  const page = draft.pages[0]!
  const accepts = () => workingQuestionnaire.safeParse({ formId: '1', definition: draft }).success
  expect(accepts()).toBe(true)
  expect(questionnaireReady(draft)).toBe(false)
  page.branches.push({
    when: { match: 'all', conditions: [{ questionId: 'missing', operator: 'answered' }] },
    destination: { kind: 'end' },
  })
  expect(accepts()).toBe(false)
  page.questionIds.push('missing')
  expect(accepts()).toBe(false)
  page.branches = []
  expect(accepts()).toBe(false)
  page.questionIds.pop()
  page.next = { kind: 'page', pageId: page.id }
  expect(accepts()).toBe(false)
  delete page.next
  expect(accepts()).toBe(true)
})

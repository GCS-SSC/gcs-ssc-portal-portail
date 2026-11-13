import { describe, expect, test } from 'bun:test'
import { createSeedState, readDemoState } from '../app/domain'
import type { DemoState } from '../app/domain'

function record(state: DemoState, id: string) {
  const bundle = state.bundles.find(item => item.id === id)
  if (!bundle) throw new Error(`Missing fixture ${id}`)
  return bundle
}

describe('persisted display values', () => {
  const invalidDates: [string, (state: DemoState) => void][] = [
    ['bundle creation', state => { record(state, 'submission-draft').createdAt = 'not-a-date' }],
    ['bundle update', state => { record(state, 'submission-draft').updatedAt = 'not-a-date' }],
    ['lifecycle event', state => {
      const event = record(state, 'submission-submitted').history[0]
      if (!event) throw new Error('Missing history fixture')
      event.at = '2026-02-30T12:00:00Z'
    }],
    ['submission snapshot', state => {
      const submitted = record(state, 'submission-submitted').submitted
      if (!submitted) throw new Error('Missing snapshot fixture')
      submitted.at = '2025-02-29T12:00:00Z'
    }],
    ['information request', state => {
      const request = record(state, 'submission-follow-up').requests[0]
      if (!request) throw new Error('Missing request fixture')
      request.requestedAt = '2026-13-01T12:00:00Z'
    }],
    ['follow-up response', state => {
      const request = record(state, 'submission-follow-up').requests[0]
      if (!request) throw new Error('Missing request fixture')
      request.responses.push({ id: 'response-invalid', text: 'Clarification', sentAt: 'yesterday', actorId: 'person-alex' })
    }],
    ['opportunity deadline', state => {
      const opportunity = state.opportunities[0]
      if (!opportunity) throw new Error('Missing opportunity fixture')
      opportunity.deadline = '2026-02-30'
    }],
  ]

  test.each(invalidDates)('corrupt %s enters recovery before rendering', (_label, corrupt) => {
    const saved = createSeedState()
    corrupt(saved)
    const result = readDemoState(JSON.stringify(saved))
    expect(result.kind).toBe('corrupt')
    expect(result.state).toEqual(createSeedState())
    const displayDate = record(result.state, 'submission-draft').updatedAt
    expect(() => new Intl.DateTimeFormat('en-CA').format(new Date(displayDate))).not.toThrow()
  })

  test.each(['', 'Infinity', 'NaN', '1e6', '12.345', '-1.00'])('invalid committed amount %s enters recovery', invalid => {
    for (const field of ['value', 'paid'] satisfies ('value' | 'paid')[]) {
      const saved = createSeedState()
      const agreement = saved.agreements[0]
      if (!agreement) throw new Error('Missing agreement fixture')
      agreement[field] = invalid
      expect(readDemoState(JSON.stringify(saved)).kind).toBe('corrupt')
    }
    const saved = createSeedState()
    const opportunity = saved.opportunities[0]
    if (!opportunity) throw new Error('Missing opportunity fixture')
    opportunity.amount = invalid
    expect(readDemoState(JSON.stringify(saved)).kind).toBe('corrupt')
  })

  test('real leap days, timezone instants and exact large amounts restore', () => {
    const saved = createSeedState()
    const opportunity = saved.opportunities[0]
    const agreement = saved.agreements[0]
    if (!opportunity || !agreement) throw new Error('Missing financial fixtures')
    opportunity.deadline = '2028-02-29'
    opportunity.amount = '0'
    agreement.value = '9007199254740993.99'
    record(saved, 'submission-draft').updatedAt = '2026-11-10T12:30:00-05:00'
    expect(readDemoState(JSON.stringify(saved))).toEqual({ kind: 'restored', state: saved })
  })

  test('blank and invalid unsent financial drafts remain recoverable drafts', () => {
    for (const amount of ['', 'not-a-number', '0']) {
      const saved = createSeedState()
      const bundle = record(saved, 'submission-draft')
      bundle.answers.progress = { progress: 'Unfinished report', expenditures: JSON.stringify({ version: 1, periodStart: 0, periodEnd: 2, isFinal: false, rows: [{ id: 'row-draft', categoryId: 'delivery', subsectionId: 'staff', description: 'Draft row', amount }] }) }
      expect(readDemoState(JSON.stringify(saved))).toEqual({ kind: 'restored', state: saved })
    }
  })
})

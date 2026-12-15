import { describe, expect, test } from 'bun:test'
import { distributionAudience as audience } from '../app/domain/otherFormDistribution'
import { selectOtherFormAudience } from '../server/domain/other-form-audience'

const first = { contextId: '10', number: 'FY-10', programId: 'p1', streamId: 's1', organizationId: '1' }
const joint = { ...first, organizationId: '2' }
const second = { ...first, contextId: '20', number: 'FY-20', streamId: 's2', organizationId: '3' }
const third = { ...second, contextId: '30', number: 'FY-30', programId: 'p2', organizationId: '4' }
const agreements = [first, joint, second, third]

describe('Other forms audience', () => {
  test('selects all published agreements or recipients for one program or stream', () => {
    expect(selectOtherFormAudience(agreements, { kind: 'all' })).toEqual(agreements)
    expect(selectOtherFormAudience(agreements, { kind: 'program', id: 'p1' })).toEqual([first, joint, second])
    expect(selectOtherFormAudience(agreements, { kind: 'stream', id: 's1' })).toEqual([first, joint])
    expect(selectOtherFormAudience(agreements, { kind: 'program', id: 'missing' })).toEqual([])
  })

  test('accepts one number or deduplicated bulk numbers and keeps every recipient of each agreement', () => {
    expect(selectOtherFormAudience(agreements, { kind: 'agreements', numbers: ['FY-20'] })).toEqual([second])
    const target = audience.parse({ kind: 'agreements', numbers: [' FY-10 ', 'FY-20', 'FY-20'] })
    expect(selectOtherFormAudience(agreements, target)).toEqual([first, joint, second])
  })

  test('rejects the whole batch for unknown or ambiguous numbers and rejects invalid requests', () => {
    expect(selectOtherFormAudience(agreements, { kind: 'agreements', numbers: ['FY-10', 'unknown'] })).toBeUndefined()
    expect(selectOtherFormAudience([...agreements, { ...first, contextId: '40' }],
      { kind: 'agreements', numbers: ['FY-10'] })).toBeUndefined()
    expect(audience.safeParse({ kind: 'agreements', numbers: [] }).success).toBe(false)
    expect(audience.safeParse({ kind: 'agreements', numbers: [' '] }).success).toBe(false)
    expect(audience.safeParse({ kind: 'all', id: 'p1' }).success).toBe(false)
  })
})

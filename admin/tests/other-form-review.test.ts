import { expect, test } from 'bun:test'
import { routeRecordId } from 'portal-portail-record-ids'
import { distributionAudience, distributionSelection, parseAudience } from '../app/domain/otherFormDistribution'
import { selectOtherFormAudience } from '../server/domain/other-form-audience'

const first = { contextId: '12', number: 'A,B', streamId: '7', organizationId: '1' }
const second = { ...first, number: 'A', contextId: '13' }
const third = { ...first, number: 'B', contextId: '14' }
const unnumbered = { ...first, number: null, contextId: '15' }
const record = routeRecordId('record', unnumbered.contextId)
const all = [first, second, third, unnumbered, { ...first, contextId: '16', number: record }]

test('each line identifies one exact number, including commas and numbers resembling displayed IDs', () => {
  const input = parseAudience('agreements', ' A,B \r\n\nA,B  ')
  expect(input).toEqual({ kind: 'agreements', numbers: ['A,B'] })
  expect(input && selectOtherFormAudience(all, input)).toEqual([first])
  const literal = parseAudience('agreements', record)
  expect(literal && selectOtherFormAudience(all, literal)?.map(row => row.contextId)).toEqual(['16'])
  expect(parseAudience('agreements', '  ')).toBeUndefined()
  expect(parseAudience('agreements', 'X'.repeat(129))).toBeUndefined()
  expect(parseAudience('agreements', 'B\nA\nB')).toEqual(parseAudience('agreements', ' A \r\nB\n'))
  expect(distributionAudience.safeParse({ kind: 'agreements', numbers: ['A\nB'] }).success).toBe(false)
  expect(distributionSelection.safeParse({ form: { formId: '1', revision: 1 }, maxRuns: null, audience: input }).success).toBe(true)
})

test('record references resolve only unnumbered agreements, together with every recipient', () => {
  const input = parseAudience('records', record + '\n' + record)
  expect(input).toEqual({ kind: 'records', contextIds: ['15'] })
  const joint = { ...unnumbered, organizationId: '2' }
  expect(input && selectOtherFormAudience([...all, joint], input)).toEqual([unnumbered, joint])
  for (const invalid of ['15', '', 'R-bad', routeRecordId('form', '15'), record + '\n15']) {
    expect(parseAudience('records', invalid)).toBeUndefined()
  }
  expect(selectOtherFormAudience(all, { kind: 'records', contextIds: ['15', '12'] })).toBeUndefined()
  expect(selectOtherFormAudience(all, { kind: 'records', contextIds: ['15', '999'] })).toBeUndefined()
  expect(selectOtherFormAudience(all, { kind: 'agreements', numbers: ['15'] })).toBeUndefined()
  expect(parseAudience('all', 'ignored')).toEqual({ kind: 'all' })
  expect(parseAudience('program', '12')).toEqual({ kind: 'program', id: '12' })
  expect(parseAudience('stream', '')).toBeUndefined()
})

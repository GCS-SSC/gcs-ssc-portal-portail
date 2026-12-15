import { expect, test } from 'bun:test'
import { agencyBusinessPath, businessContext, invalidContextTime, issuedKey, productionRevision, sharedOpportunities, sharedOpportunity, sharedOpportunityWrite } from '../app/domain/production'

test('requires an agreement stream and valid dates without a separate recipient mapping', () => {
  const base = {
    title: { en: ' Record ', fr: ' Dossier ' },
    opensAt: '2026-01-01T00:00:00Z', closesAt: '2026-02-01T00:00:00Z'
  }
  expect(businessContext.safeParse({ ...base, kind: 'agreement' }).success).toBe(false)
  expect(businessContext.parse({ ...base, kind: 'agreement', streamId: 'stream' }))
    .toMatchObject({ title: { en: 'Record', fr: 'Dossier' }, financial: [] })
  const opportunity = { ...base, kind: 'opportunity', businessReference: 'A', supportEmail: 'help@example.org', streams: [{ id: 'stream', title: base.title }] }
  expect(businessContext.safeParse(opportunity).success).toBe(true)
  expect(businessContext.safeParse({ ...opportunity, streams: [] }).success).toBe(false)
  expect(businessContext.safeParse({ ...opportunity, closesAt: base.opensAt }).success).toBe(false)
})

test('validates key issuance and revision boundaries', () => {
  const keys = { id: 'key', agencyId: 'agency', connectionId: 'source', operations: ['connection:read'], issuedAt: 'now' }
  expect(issuedKey.safeParse({ ...keys, token: '' }).success).toBe(false)
  expect(issuedKey.safeParse({ ...keys, token: 'fixture' }).success).toBe(true)
  expect(issuedKey.safeParse({ ...keys, token: 'fixture', operations: ['context:write'] }).success).toBe(false)
  expect(productionRevision.safeParse(2147483647).success).toBe(true)
  expect(productionRevision.safeParse(2147483648).success).toBe(false)
  expect(agencyBusinessPath('agency/alternate')).toBe('/v1/business/agencies/agency%2Falternate')
})

test('shared opportunity revisions preserve the schedule and metadata of the selected version', () => {
  const title = { en: 'Renewal', fr: 'Renouveau' }
  const information = { summary: title, maximumCents: 0, applicants: [{ id: 'nonprofit', title }], objectives: [title], support: title }
  const context = { kind: 'opportunity', businessReference: 'A', supportEmail: 'help@example.org', title, streams: [{ id: '1307', title }], information }
  const record = { id: '1312', revision: 1, context }
  const opensAt = '2030-01-01T00:00:00Z'
  const closesAt = '2030-02-01T00:00:00Z'
  const scheduled = { ...record, revision: 2, context: { ...context, opensAt, closesAt } }
  expect(sharedOpportunity.parse(record)).toEqual(record)
  expect(sharedOpportunities.parse([scheduled])).toEqual([scheduled])
  expect(sharedOpportunity.safeParse({ ...record, revision: 0 }).success).toBe(false)
  for (const invalid of [
    { kind: 'agreement' }, { streams: [] }, { opensAt }, { closesAt }, { opensAt, closesAt: opensAt },
    { opensAt: closesAt, closesAt: opensAt },
  ]) expect(sharedOpportunity.safeParse({ ...record, context: { ...context, ...invalid } }).success).toBe(false)
})

test('opportunity writes require distinct streams and support scheduling a previously unscheduled record', () => {
  const create = { businessReference: 'A', supportEmail: 'help@example.org', id: '1312', expectedRevision: 0, title: { en: 'Renewal', fr: 'Renouveau' }, streamIds: ['1307', '1702'] }
  const window = { opensAt: '2030-01-01T00:00:00Z', closesAt: '2030-02-01T00:00:00Z' }
  const edit = { ...create, expectedRevision: 1, window }
  expect(sharedOpportunityWrite.parse(create)).toEqual(create)
  expect(sharedOpportunityWrite.parse(edit)).toEqual(edit)
  for (const invalid of [
    { businessReference: ' ' }, { supportEmail: 'invalid' },
    { id: '' }, { expectedRevision: -1 }, { expectedRevision: 1.5 }, { streamIds: [] },
    { streamIds: ['1307', '1307'] }, { streamIds: undefined }, { title: { en: 'Renewal', fr: ' ' } },
    { window: { opensAt: window.opensAt } }, { window: { ...window, closesAt: window.opensAt } },
    { window: { opensAt: window.closesAt, closesAt: window.opensAt } },
  ]) expect(sharedOpportunityWrite.safeParse({ ...create, ...invalid }).success).toBe(false)
})

test('agreement feedback identifies the first invalid UTC time using the context schedule rules', () => {
  const opensAt = '2026-01-01T00:00:00Z'
  const closesAt = '2026-01-02T00:00:00Z'
  expect(invalidContextTime({ opensAt: '', closesAt: '' })).toBe('opensAt')
  expect(invalidContextTime({ opensAt: '2026-02-30T00:00:00Z', closesAt })).toBe('opensAt')
  expect(invalidContextTime({ opensAt, closesAt: '2026-01-02T12:00:00' })).toBe('closesAt')
  expect(invalidContextTime({ opensAt, closesAt: opensAt })).toBe('closesAt')
  expect(invalidContextTime({ opensAt: closesAt, closesAt: opensAt })).toBe('closesAt')
  expect(invalidContextTime({ opensAt: ' ' + opensAt, closesAt: closesAt + ' ' })).toBeUndefined()
})

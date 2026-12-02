import { expect, test } from 'bun:test'
import { agencyBusinessPath, businessContext, issuedKey, productionRevision } from '../app/domain/production'

test('requires valid dates and a proponent for agreement context', () => {
  const base = {
    title: { en: ' Record ', fr: ' Dossier ' }, streamId: 'stream',
    opensAt: '2026-01-01T00:00:00Z', closesAt: '2026-02-01T00:00:00Z', proponentIds: []
  }
  expect(businessContext.safeParse({ ...base, kind: 'agreement' }).success).toBe(false)
  expect(businessContext.parse({ ...base, kind: 'agreement', proponentIds: ['proponent'] }))
    .toMatchObject({ title: { en: 'Record', fr: 'Dossier' }, financial: [] })
  expect(businessContext.safeParse({ ...base, kind: 'opportunity' }).success).toBe(true)
  expect(businessContext.safeParse({ ...base, kind: 'opportunity', closesAt: base.opensAt }).success).toBe(false)
})

test('validates key issuance and revision boundaries', () => {
  const keys = { id: 'key', agencyId: 'agency', connectionId: 'source', operations: ['context:write'], issuedAt: 'now' }
  expect(issuedKey.safeParse({ ...keys, token: '' }).success).toBe(false)
  expect(issuedKey.safeParse({ ...keys, token: 'fixture' }).success).toBe(true)
  expect(issuedKey.safeParse({ ...keys, token: 'fixture', operations: ['arbitrary'] }).success).toBe(false)
  expect(productionRevision.safeParse(2147483647).success).toBe(true)
  expect(productionRevision.safeParse(2147483648).success).toBe(false)
  expect(agencyBusinessPath('agency/alternate')).toBe('/api/business/agencies/agency%2Falternate')
})

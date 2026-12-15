import { expect, test } from 'bun:test'
import { adminProfile } from '../app/domain/production'
import { adminActions } from '../../shared/auth/admin'
import { agencyInputSchema, agencyRenameSchema } from '../shared/agency'

test('agency creation requires bilingual names and a manual or connected source', () => {
  const agency = { acronym: 'NR', name: { en: 'North Rapids', fr: 'Rapides du Nord' } }
  for (const source of ['manual', 'connected']) {
    const input = { ...agency, source }
    expect(agencyInputSchema.parse(input)).toEqual(input)
  }
  expect(agencyInputSchema.safeParse({ ...agency, source: 'manual', name: { ...agency.name, fr: ' ' } }).success).toBe(false)
})

test('creation and profiles reject missing or invalid agency sources', () => {
  const agency = { acronym: 'NR', name: { en: 'North Rapids', fr: 'Rapides du Nord' } }
  for (const input of [agency, { ...agency, source: 'extension' }, { ...agency, source: null }]) {
    expect(agencyInputSchema.safeParse(input).success).toBe(false)
    expect(adminProfile.safeParse({ isRoot: true, agencies: [{ ...input, id: '801', role: null }] }).success).toBe(false)
  }
})

test('the same staff profile keeps separate write permissions for each agency', () => {
  const editor = { id: '801', source: 'connected', acronym: 'NR', name: { en: 'North Rapids', fr: 'Rapides du Nord' }, role: 'editor' }
  const viewer = { id: '802', source: 'manual', acronym: 'SL', name: { en: 'South Lake', fr: 'Lac du Sud' }, role: 'viewer' }
  const profile = adminProfile.parse({ isRoot: false, agencies: [editor, viewer] })
  expect(profile.agencies).toEqual([editor, viewer])
  expect(profile.agencies.map(({ id, role }) => [id, role && adminActions[role]])).toEqual([
    ['801', ['read', 'write']],
    ['802', ['read']],
  ])
  expect(adminProfile.safeParse({ ...profile, agencies: [{ ...viewer, role: 'root' }] }).success).toBe(false)
})

test('agency corrections require the original names and acronym and exclude source and identity', () => {
  const expected = { acronym: 'NR', name: { en: 'North Rapids', fr: 'Rapides du Nord' } }
  const name = { en: 'N'.repeat(255), fr: 'R' }
  const correction = { acronym: 'N'.repeat(24), name, expected }
  expect(agencyRenameSchema.parse({ ...correction, acronym: ' ' + correction.acronym, name: { ...name, fr: ' R ' } })).toEqual(correction)
  for (const change of [
    { id: '55' }, { source: 'connected' }, { expected: undefined }, { expected: { name } },
    { acronym: ' ' }, { acronym: 'N'.repeat(25) }, { name: { ...name, en: '' } }, { name: { ...name, fr: 'N'.repeat(256) } },
  ]) expect(agencyRenameSchema.safeParse({ ...correction, ...change }).success).toBe(false)
})

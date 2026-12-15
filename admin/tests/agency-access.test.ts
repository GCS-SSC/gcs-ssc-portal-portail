import { expect, test } from 'bun:test'
import { routeRecordId } from 'portal-portail-record-ids'
import { agencyGrants, canWriteAgency, delegationPath, grantCommand, hasAccountDraft, refreshedGrant } from '../app/domain/agencyAccess'
import { adminAccess } from '../app/domain/production'
import { localePathFor } from '../app/locales/common'

const access = adminAccess.parse({
  accounts: [
    { id: '10', name: 'Root', email: 'root@example.test', isRoot: true },
    { id: '11', name: 'Officer', email: 'officer@example.test', isRoot: false },
    { id: '12', name: 'Reader', email: 'reader@example.test', isRoot: false },
  ],
  grants: [
    { userId: '11', agencyId: '80', role: 'editor' },
    { userId: '11', agencyId: '81', role: 'viewer' },
    { userId: '12', agencyId: '80', role: 'administrator' },
  ],
  keys: [],
})

test('accounts and roles retain the owning agency and allow an unscoped entry', () => {
  for (const view of ['accounts', 'roles'] as const) {
    expect(localePathFor(delegationPath(view, '80'), 'fr')).toBe('/fr/acces?view=' + view + '&agency=' + routeRecordId('agency', '80'))
    expect(localePathFor(delegationPath(view), 'en')).toBe('/en/access?view=' + view)
  }
})

test('each staff field protects even an incomplete entry until it is cleared', () => {
  const draft = { name: '', email: '', password: '' }
  for (const field of ['name', 'email', 'password'] as const) {
    draft[field] = ' '
    expect(hasAccountDraft(draft)).toBe(true)
    draft[field] = ''
    expect(hasAccountDraft(draft)).toBe(false)
  }
})

test('agency grant review returns the named staff with grants for that agency only', () => {
  expect(agencyGrants(access, '81')).toEqual([{ ...access.accounts[1], role: 'viewer' }])
  expect(agencyGrants(access, '80').map(row => row.role)).toEqual(['editor', 'administrator'])
  expect(agencyGrants(access, '82')).toEqual([])
})

test('only a valid choice for the selected staff and agency produces a command', () => {
  const draft = { userId: '11', agencyId: '80', role: 'viewer' }
  const target = { access, agencyIds: ['80'] }
  expect(grantCommand(target, draft)).toEqual(draft)
  expect(grantCommand(target, { ...draft, role: 'remove' })).toEqual({ ...draft, role: null })
  for (const change of [
    { userId: '10' }, { userId: '99' }, { agencyId: '81' }, { agencyId: '' }, { role: '' }, { role: 'root' },
  ]) expect(grantCommand(target, { ...draft, ...change })).toBeUndefined()
  expect(grantCommand({ access, agencyIds: ['81'] }, { userId: '12', agencyId: '81', role: 'remove' })).toBeUndefined()
})

test('a refresh reconciles the chosen person and role against only the latest grant for that pair', () => {
  const pair = { userId: '11', agencyId: '80' }
  expect(refreshedGrant(access, pair)).toEqual({ userId: '11', role: 'editor' })
  expect(refreshedGrant({ ...access, grants: access.grants.slice(1) }, pair)).toEqual({ userId: '11', role: '' })
  expect(refreshedGrant(access, { ...pair, agencyId: '' })).toEqual({ userId: '11', role: '' })
  for (const userId of ['10', '99', '']) {
    expect(refreshedGrant(access, { ...pair, userId })).toEqual({ userId: '', role: '' })
  }
})

test('an unconfirmed agency grant blocks cached write actions until the profile is checked', () => {
  const agency = { id: '80', role: 'editor' } as const
  for (const isRoot of [true, false]) {
    expect(canWriteAgency({ agency, isRoot, unverified: ['80'] })).toBe(false)
    expect(canWriteAgency({ agency, isRoot, unverified: ['81'] })).toBe(true)
    expect(canWriteAgency({ agency: { ...agency, role: 'viewer' }, isRoot, unverified: [] })).toBe(isRoot)
    expect(canWriteAgency({ agency: { ...agency, role: 'administrator' }, isRoot, unverified: [] })).toBe(true)
    expect(canWriteAgency({ agency: undefined, isRoot, unverified: [] })).toBe(false)
  }
})

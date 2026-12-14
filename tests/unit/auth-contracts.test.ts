import { expect, test } from 'bun:test'
import { adminActions, adminRoles } from '../../shared/auth/admin'
import { portalActions, portalRoles, scopeForPortalSubject } from '../../shared/auth/portal'

test('Admin agency roles retain their read and write actions', () => {
  expect(adminRoles.map(role => adminActions[role])).toEqual([
    ['read'],
    ['read', 'write'],
    ['read', 'write'],
  ])
})

test('Portal subject roles retain their view, edit, and submit actions', () => {
  expect(portalRoles.map(role => portalActions[role])).toEqual([
    ['view'],
    ['view', 'edit'],
    ['view', 'edit', 'submit'],
  ])
})

test('Agreement scopes retain the exact record and distinguish submission subjects', () => {
  const agreement = { kind: 'agreement', agencyId: 'agency-1', id: 'agreement-1' } as const

  expect(scopeForPortalSubject(agreement)).toEqual({
    kind: 'agreement', agencyId: 'agency-1', recordId: 'agreement-1', subject: 'agreement',
  })
  expect(scopeForPortalSubject({ ...agreement, subject: 'claim' })).toEqual({
    kind: 'agreement', agencyId: 'agency-1', recordId: 'agreement-1', subject: 'claim',
  })
})

test('Opportunity scopes use the agency and subject without a record key', () => {
  const opportunity = { kind: 'opportunity', agencyId: 'agency-1', id: 'opportunity-1' } as const
  const scope = { kind: 'opportunity', agencyId: 'agency-1', recordId: '', subject: 'application' } as const

  expect(scopeForPortalSubject(opportunity)).toEqual(scope)
  expect(scopeForPortalSubject({ ...opportunity, id: 'opportunity-2' })).toEqual(scope)
  expect(scopeForPortalSubject({ ...opportunity, agencyId: 'agency-2' })).toEqual({ ...scope, agencyId: 'agency-2' })
})

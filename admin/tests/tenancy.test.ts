import { expect, test } from 'bun:test'
import { initialTenancy } from '../app/data/tenancy'
import { agencyForActor, changeAgencyMember, createFundingAgency, DEFAULT_ACTOR_ID, ROOT_ACTOR_ID } from '../app/domain/tenancy'

const agency = { id: 'agency-test', name: 'North Rapids Test Agency', source: 'manual' } as const
const change = { kind: 'add', id: 'member-test', name: 'Lina Test', email: 'lina@example.test' } as const

test('root creates a funding organization and delegates and revokes its administrator', () => {
  const created = createFundingAgency({ state: initialTenancy, actorId: ROOT_ACTOR_ID, agency })
  if (created.kind !== 'saved') throw new Error(created.error)
  const granted = changeAgencyMember({ state: created.state, actorId: ROOT_ACTOR_ID, agencyId: agency.id, change })
  if (granted.kind !== 'saved') throw new Error(granted.error)
  expect(agencyForActor(granted.state, change.id)).toEqual(agency)
  const revoked = changeAgencyMember({ state: granted.state, actorId: ROOT_ACTOR_ID, agencyId: agency.id, change: { kind: 'remove', id: change.id } })
  if (revoked.kind !== 'saved') throw new Error(revoked.error)
  expect(agencyForActor(revoked.state, change.id)).toBeNull()
})

test('agency administration can manage its own staff without granting administration or crossing tenants', () => {
  expect(createFundingAgency({ state: initialTenancy, actorId: DEFAULT_ACTOR_ID, agency }).kind).toBe('error')
  expect(changeAgencyMember({ state: initialTenancy, actorId: DEFAULT_ACTOR_ID, agencyId: 'agency-extension', change }).kind).toBe('error')
  const added = changeAgencyMember({ state: initialTenancy, actorId: DEFAULT_ACTOR_ID, agencyId: 'agency-manual', change })
  if (added.kind !== 'saved') throw new Error(added.error)
  expect(added.state.members.find(member => member.id === change.id)?.role).toBe('staff')
  expect(agencyForActor(added.state, change.id)).toBeNull()
})

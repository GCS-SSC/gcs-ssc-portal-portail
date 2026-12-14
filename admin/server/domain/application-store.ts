import { sql } from 'kysely'
import type { Pool, PoolClient } from 'pg'
import type { ApplicationSetup } from '../../app/domain/applicationSetup'
import { currentSetup } from './application-release'

export async function applicationHead(db: Pick<Pool | PoolClient, 'query'>, agencyId: string, opportunityId: string) {
  const { getAuthRuntime } = await import('../auth/runtime')
  const query = sql`SELECT setup, command FROM business.application_setups
    WHERE agency_id=${agencyId} AND opportunity_id=${opportunityId}
    ORDER BY revision DESC LIMIT 1`.compile(getAuthRuntime().identityDb)
  const { rows } = await db.query<{ setup: unknown; command: unknown }>(query.sql, [...query.parameters])
  return { setup: currentSetup(rows[0]?.setup), command: rows[0]?.command }
}

type StaffName = { id: string; name: string }

export async function displaySetup(setup: ApplicationSetup, lookup: (ids: string[]) => Promise<StaffName[]>) {
  const { updatedBy, publishedBy, acknowledgedBy: _acknowledgedBy, ...details } = setup
  const ids = [...new Set([updatedBy, publishedBy].filter(id => id !== undefined))]
  const staff = ids.length ? await lookup(ids) : []
  const names = new Map(staff.map(person => [person.id, person.name.trim()]))
  return {
    ...details,
    updatedByName: updatedBy ? names.get(updatedBy) : undefined,
    publishedByName: publishedBy ? names.get(publishedBy) : undefined,
  }
}

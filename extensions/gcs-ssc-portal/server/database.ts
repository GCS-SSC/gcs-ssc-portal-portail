import { Kysely, sql } from 'kysely'
import type { Generated } from 'kysely'
import type { Connection, EXPORT_TABLE } from './config.ts'
import { DELIVERY_TABLE } from './config.ts'

interface ExportRow {
  agency_id: string
  connection_id: string
  sequence: string
  submission_id: string
  evidence: unknown
}

interface DeliveryRow {
  agency_id: string
  connection_id: string
  sequence: string
  item_id: string
  outcome: Generated<unknown>
  acknowledged_at: Generated<Date | null>
  next_attempt_at: Generated<Date>
  last_error: Generated<string | null>
}

interface Database {
  [EXPORT_TABLE]: ExportRow
  [DELIVERY_TABLE]: DeliveryRow
}

export function extensionDb(db: unknown): Kysely<Database> {
  if (!(db instanceof Kysely)) throw new Error('The GCS extension requires a Kysely database.')
  return db
}

export const json = (value: unknown) => sql<unknown>`${JSON.stringify(value)}::jsonb`

export function owner(connection: Connection) {
  return { agency_id: connection.hostAgencyId, connection_id: connection.connectionId }
}

export function dueDeliveries(db: Kysely<Database>, connection: Connection) {
  return db.selectFrom(DELIVERY_TABLE).select([sql<string>`sequence::text`.as('sequence'), 'item_id'])
    .where('agency_id', '=', connection.hostAgencyId)
    .where('connection_id', '=', connection.connectionId)
    .where('acknowledged_at', 'is', null)
    .where('next_attempt_at', '<=', sql<Date>`now()`)
    .orderBy('next_attempt_at')
    .orderBy('sequence')
    .orderBy('item_id')
    .limit(25)
}

export type ExtensionDatabase = Kysely<Database>

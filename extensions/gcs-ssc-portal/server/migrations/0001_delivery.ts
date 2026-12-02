import { defineGcsExtensionMigration } from '@gcs-ssc/extensions/server'
import { sql } from 'kysely'
import { DELIVERY_TABLE, EXPORT_TABLE } from '../config.ts'

export default defineGcsExtensionMigration({
  async up(db) {
    await sql`
      CREATE TABLE ${sql.table(EXPORT_TABLE)} (
        agency_id bigint NOT NULL,
        connection_id text NOT NULL,
        sequence bigint NOT NULL CHECK (sequence > 0),
        submission_id text NOT NULL,
        evidence jsonb NOT NULL,
        PRIMARY KEY (agency_id, connection_id, sequence)
      )
    `.execute(db)
    await sql`
      CREATE TABLE ${sql.table(DELIVERY_TABLE)} (
        agency_id bigint NOT NULL,
        connection_id text NOT NULL,
        sequence bigint NOT NULL,
        item_id text NOT NULL,
        outcome jsonb,
        acknowledged_at timestamptz,
        next_attempt_at timestamptz NOT NULL DEFAULT now(),
        last_error text,
        PRIMARY KEY (agency_id, connection_id, sequence, item_id),
        FOREIGN KEY (agency_id, connection_id, sequence)
          REFERENCES ${sql.table(EXPORT_TABLE)} (agency_id, connection_id, sequence),
        CHECK (acknowledged_at IS NULL OR outcome IS NOT NULL)
      )
    `.execute(db)
    await sql`
      CREATE INDEX gcs_ssc_portal_pending_delivery
        ON ${sql.table(DELIVERY_TABLE)} (agency_id, connection_id, next_attempt_at, sequence)
        WHERE acknowledged_at IS NULL
    `.execute(db)
  },
  async down(db) {
    await db.schema.dropTable(DELIVERY_TABLE).execute()
    await db.schema.dropTable(EXPORT_TABLE).execute()
  }
})

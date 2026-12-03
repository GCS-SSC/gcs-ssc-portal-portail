import { hashPassword } from 'better-auth/crypto'
import { devFixturePassword, fixtureAccounts } from '../dev-fixture'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { Pool } from 'pg'
import { demoMigration } from './browser-fixture'

const local = process.argv[2] === '--local'
const password = local ? devFixturePassword : process.env.DEMO_PASSWORD
if (!password || password.length < 12 || password.length > 128) {
  throw new Error('Set DEMO_PASSWORD to 12–128 characters')
}

for (const app of ['admin', 'portal'] as const) {
  const connectionString = process.env[app.toUpperCase() + '_MIGRATION_DATABASE_URL']
  if (!connectionString) throw new Error('Set ' + app.toUpperCase() + '_MIGRATION_DATABASE_URL to the migrated fixture database')
  const url = new URL(connectionString)
  const name = 'gcs_' + app + (local ? '_dev' : '_demo')
  if (local && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Local fixtures require a loopback PostgreSQL connection')
  }
  const database = new Kysely({ dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }) })
  try {
    await database.transaction().execute(async db => {
      const { rows } = await sql<{ name: string }>`SELECT current_database() AS name`.execute(db)
      if (rows[0]?.name !== name) throw new Error('Fixtures require database ' + name)
      await sql`SELECT pg_advisory_xact_lock(hashtext('gcs-ssc-portal-portail:migrate'))`.execute(db)
      const seed = 'fixtures/browser-v1'
      const result = await sql`INSERT INTO migrations.applied (name, checksum) VALUES (${seed}, ${'v1'})
        ON CONFLICT DO NOTHING RETURNING name`.execute(db)
      if (result.rows.length) {
        await demoMigration(app, password).up(db)
      } else if (local) {
        const { id, email } = fixtureAccounts[app]
        await sql`UPDATE account SET password = ${await hashPassword(password)}, "updatedAt" = now()
          FROM "user" WHERE account."userId" = "user".id AND account."providerId" = 'credential'
          AND "user".id = ${id} AND "user".email = ${email}`.execute(db)
      }
    })
  } finally {
    await database.destroy()
  }
}

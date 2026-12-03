import { Kysely, PostgresDialect, sql } from 'kysely'
import { Pool } from 'pg'
import { demoMigration } from './browser-fixture'

const password = process.env.DEMO_PASSWORD
if (!password || password.length < 12 || password.length > 128) throw new Error('Set DEMO_PASSWORD to 12–128 characters')

for (const app of ['admin', 'portal'] as const) {
  const connectionString = process.env[app.toUpperCase() + '_MIGRATION_DATABASE_URL']
  if (!connectionString) throw new Error('Missing browser fixture database URL')
  const database = new Kysely({ dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }) })
  try {
    await database.transaction().execute(async db => {
      const { rows } = await sql<{ name: string }>`SELECT current_database() AS name`.execute(db)
      if (rows[0]?.name !== 'gcs_' + app + '_demo') throw new Error('Browser fixtures require a disposable test database')
      await demoMigration(app, password).up(db)
    })
  } finally {
    await database.destroy()
  }
}

import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { Kysely, PostgresDialect, sql } from 'kysely'

const app = process.argv[2]
if (app !== 'admin' && app !== 'portal') throw new Error('Choose admin or portal.')
const prefix = app.toUpperCase()
const migrationUrl = process.env[prefix + '_MIGRATION_DATABASE_URL']
if (!migrationUrl) throw new Error('Set ' + prefix + '_MIGRATION_DATABASE_URL to the owning migration role URL.')

const directory = new URL('../' + app + '/server/', import.meta.url)
const files = []
for (const owner of ['auth', 'database']) {
  const folder = new URL(owner + '/migrations/', directory)
  const names = (await readdir(folder)).filter(name => /^\d{3}_[a-z_-]+\.sql$/.test(name)).sort()
  if (!names.length) throw new Error('No migrations found for ' + app + '/' + owner)
  for (const name of names) {
    const contents = await readFile(new URL(name, folder), 'utf8')
    const transaction = /^\s*BEGIN;\s*([\s\S]+?)\s*COMMIT;\s*$/i.exec(contents)
    files.push({ name: owner + '/' + name, contents, sql: transaction?.[1] ?? contents })
  }
}

interface Database {
  'migrations.applied': { name: string; checksum: string }
}
const demo = process.argv[3] === '--demo'
const database = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: migrationUrl }) })
})
try {
  await database.transaction().execute(async db => {
    if (demo) {
      const result = await sql<{ name: string }>`SELECT current_database() AS name`.execute(db)
      if (result.rows[0]?.name !== 'gcs_' + app + '_demo') throw new Error('Demo seeding requires a dedicated demo database')
    }
    await sql`SELECT pg_advisory_xact_lock(hashtext('gcs-ssc-portal-portail:migrate'))`.execute(db)
    await db.schema.createSchema('migrations').ifNotExists().execute()
    await db.schema.createTable('migrations.applied').ifNotExists()
      .addColumn('name', 'text', column => column.primaryKey())
      .addColumn('checksum', 'text', column => column.notNull()).execute()
    for (const { name, contents, sql: statements } of files) {
      const checksum = createHash('sha256').update(contents).digest('hex')
      const existing = await db.selectFrom('migrations.applied').select('checksum').where('name', '=', name).executeTakeFirst()
      if (existing?.checksum === checksum) continue
      if (existing) throw new Error('Migration differs from the applied file: ' + name)
      await sql.raw(statements).execute(db)
      await db.insertInto('migrations.applied').values({ name, checksum }).execute()
    }
    if (demo) {
      const name = 'demo/9999_seed'
      const seedVersion = 'v2'
      const existing = await db.selectFrom('migrations.applied').select('checksum').where('name', '=', name).executeTakeFirst()
      if (existing?.checksum === seedVersion) return
      if (existing) throw new Error('This database uses the retired demo seed. Provision fresh demo databases.')
      const password = process.env.DEMO_PASSWORD
      if (!password || password.length < 12 || password.length > 128) throw new Error('Set DEMO_PASSWORD to 12–128 characters')
      const { demoMigration } = await import('./demo/seed')
      await demoMigration(app, password).up(db)
      await db.insertInto('migrations.applied').values({ name, checksum: seedVersion }).execute()
    }
  })
} finally {
  await database.destroy()
}

process.stdout.write(app + ' migrations are current.\n')

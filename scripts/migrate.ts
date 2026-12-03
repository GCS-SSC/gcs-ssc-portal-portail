import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { Kysely, PostgresDialect, sql } from 'kysely'

const app = process.argv[2]
if ((app !== 'admin' && app !== 'portal') || process.argv.length !== 3) throw new Error('Usage: bun scripts/migrate.ts admin|portal')
const prefix = app.toUpperCase()
const migrationUrl = process.env[prefix + '_MIGRATION_DATABASE_URL']
if (!migrationUrl) throw new Error('Set ' + prefix + '_MIGRATION_DATABASE_URL to the owning migration role URL.')

const directory = new URL('../' + app + '/server/', import.meta.url)
const files = await Promise.all(['001_row_capture.sql', '002_request_ids.sql'].map(async name => {
  const contents = await readFile(new URL('../packages/audit/' + name, import.meta.url), 'utf8')
  return { name: 'audit/' + name, contents, sql: contents }
}))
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
const database = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: migrationUrl }) })
})
try {
  await database.transaction().execute(async db => {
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
  })
} finally {
  await database.destroy()
}

process.stdout.write(app + ' migrations are current.\n')

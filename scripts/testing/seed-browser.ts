import { hashPassword } from 'better-auth/crypto'
import { adminFixturePersonas, adminFixtureStaff, devFixturePassword, portalFixtureMembers, portalFixturePersonas } from '../dev-fixture'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { Pool } from 'pg'
import { demoMigration, seedManualCatalogue, seedStreamCosts } from './browser-fixture'
import { seedPortalLayouts } from './portal-layout-fixture'
import { seedManualFinancialFollowUps } from './manual-financial-follow-up-fixture'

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
      }
      if (app === 'admin') await seedStreamCosts(db)
      if (local) {
        if (app === 'portal' && !result.rows.length) await seedManualCatalogue(db)
        const hash = await hashPassword(password)
        const marker = 'fixtures/' + app + '-personas-v1'
        const personas = await sql`INSERT INTO migrations.applied (name, checksum)
          VALUES (${marker}, 'v1') ON CONFLICT DO NOTHING RETURNING name`.execute(db)
        if (personas.rows.length) {
          const staff = app === 'admin' ? adminFixtureStaff : portalFixtureMembers
          for (const { id, email, name, role } of staff) {
            await sql`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
              VALUES (${id}, ${name}, ${email}, true, now(), now())`.execute(db)
            await sql`INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
              VALUES (${id}, ${id}, 'credential', ${id}, ${hash}, now(), now())`.execute(db)
            if (app === 'admin') {
              await sql`INSERT INTO admin_agency_grant (agency_id, user_id, role)
                VALUES ('1301', ${id}, ${role})`.execute(db)
            } else {
              await sql`INSERT INTO portal_membership (organization_id, user_id, role)
                VALUES ('1305', ${id}, 'member')`.execute(db)
              await sql`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
                VALUES ('1305', ${id}, '1301', 'agreement', '1304', 'agreement', ${role}),
                  ('1305', ${id}, '1301', 'opportunity', '', 'application', ${role})`.execute(db)
            }
          }
        }
        const accounts = app === 'admin' ? adminFixturePersonas : portalFixturePersonas
        for (const { id, email } of accounts) {
          await sql`UPDATE account SET password = ${hash}, "updatedAt" = now()
            FROM "user" WHERE account."userId" = "user".id AND account."providerId" = 'credential'
            AND "user".id = ${id} AND "user".email = ${email}`.execute(db)
        }
      }
      if (app === 'portal') {
        await seedPortalLayouts(db)
        if (local) await seedManualFinancialFollowUps(db)
      }
    })
  } finally {
    await database.destroy()
  }
}

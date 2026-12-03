import { resolve } from 'node:path'

const name = 'gcs-ssc-portal-portail-dev'
const password = 'local-postgres-owner'

export async function localDevDatabase(root: string, seed: boolean) {
  async function docker(args: string[], stdin?: string) {
    const process = Bun.spawn(['docker', ...args], { stdin: stdin === undefined ? 'ignore' : new Blob([stdin]), stdout: 'pipe', stderr: 'inherit' })
    const output = await new Response(process.stdout).text()
    if (await process.exited) throw new Error('Local dev PostgreSQL command failed: docker ' + args[0])
    return output.trim()
  }

  const existing = await docker(['ps', '-aq', '--filter', 'name=^/' + name + '$'])
  if (!existing && !seed) return undefined
  async function start(container: string, initialized: string) {
    if (initialized) await docker(['start', container])
    else {
      await docker(['run', '--detach', '--name', container, '--publish', '127.0.0.1::5432',
        '--env', 'POSTGRES_PASSWORD=' + password, 'postgres:17-alpine'])
    }
    for (let attempt = 0; attempt < 50; attempt++) {
      const ready = Bun.spawn(['docker', 'exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], {
        stdout: 'ignore', stderr: 'ignore',
      })
      if (await ready.exited === 0) return
      await Bun.sleep(200)
    }
    throw new Error('Local dev PostgreSQL did not become ready')
  }

  await start(name, existing)
  const port = (await docker(['port', name, '5432/tcp'])).split(':').at(-1)
  const url = (user: string, secret: string, app: string) => `postgres://${user}:${secret}@127.0.0.1:${port}/gcs_${app}_dev`
  const access = name + '-access'
  const accessExists = await docker(['ps', '-aq', '--filter', 'name=^/' + access + '$'])
  await start(access, accessExists)
  const accessPsql = ['exec', '-i', access, 'psql', '-v', 'ON_ERROR_STOP=1', '-q', '-U', 'postgres']
  const schemaInstalled = await docker([...accessPsql, '-Atc', "SELECT to_regclass('audit.access_event') IS NOT NULL"])
  if (schemaInstalled === 'f') {
    const schema = await Bun.file(resolve(root, 'packages/audit/access.sql')).text()
    const grants = await Bun.file(resolve(root, 'scripts/testing/grant-access-runtime.sql')).text()
    await docker([...accessPsql, '--single-transaction', '-f', '-'], schema + '\n' + grants)
  }
  const oldIdentifiers = await docker([...accessPsql, '-Atc', "SELECT data_type <> 'text' FROM information_schema.columns WHERE table_schema='audit' AND table_name='access_event' AND column_name='id'"])
  if (seed && oldIdentifiers === 't') {
    const upgrade = await Bun.file(resolve(root, 'packages/audit/access-request-ids.sql')).text()
    await docker([...accessPsql, '--single-transaction', '-f', '-'], upgrade)
  }
  const accessPort = (await docker(['port', access, '5432/tcp'])).split(':').at(-1)
  const accessUrl = (user: string, secret: string) => `postgres://${user}:${secret}@127.0.0.1:${accessPort}/postgres`
  const env = {
    ...process.env,
    ADMIN_MIGRATION_DATABASE_URL: url('postgres', password, 'admin'),
    PORTAL_MIGRATION_DATABASE_URL: url('postgres', password, 'portal'),
    ADMIN_DATABASE_URL: url('admin_runtime', 'admin-runtime-test', 'admin'),
    PORTAL_DATABASE_URL: url('portal_runtime', 'portal-runtime-test', 'portal'),
    ADMIN_PORTAL_DATABASE_URL: url('admin_portal_runtime', 'admin-portals-test', 'portal'),
    ADMIN_PORTAL_AUDIT_DATABASE_URL: url('admin_portal_audit_reader', 'admin-portal-audit-test', 'portal'),
    ADMIN_ACCESS_LOG_DATABASE_URL: accessUrl('admin_audit_writer', 'admin-audit-writer-test'),
    PORTAL_ACCESS_LOG_DATABASE_URL: accessUrl('portal_audit_writer', 'portal-audit-writer-test'),
    ADMIN_ACCESS_LOG_READER_DATABASE_URL: accessUrl('audit_reader', 'audit-reader-test'),
    ADMIN_AUTH_SECRET: 'local-admin-fixture-auth-secret-only',
    PORTAL_AUTH_SECRET: 'local-portal-fixture-auth-secret-only',
  }
  const psql = ['exec', '-i', name, 'psql', '-v', 'ON_ERROR_STOP=1', '-q', '-U', 'postgres']
  if (!existing) {
    const bootstrap = await Bun.file(resolve(root, 'scripts/testing/bootstrap-production.sql')).text()
    await docker(psql, bootstrap.replaceAll('gcs_admin', 'gcs_admin_dev').replaceAll('gcs_portal', 'gcs_portal_dev'))
  }
  if (seed) {
    for (const app of ['admin', 'portal']) {
      const migration = Bun.spawn(['bun', 'scripts/migrate.ts', app], { cwd: root, env, stdio: ['inherit', 'inherit', 'inherit'] })
      if (await migration.exited) throw new Error('Local dev migration failed for ' + app)
      const grants = await Bun.file(resolve(root, 'scripts/testing/grant-' + app + '-runtime.sql')).text()
      await docker([...psql, '-d', 'gcs_' + app + '_dev'], grants)
    }
  }
  return env
}

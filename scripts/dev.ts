import { rm } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { localDevDatabase } from './dev-database'

const { values } = parseArgs({
  options: {
    app: { type: 'string' },
    port: { type: 'string', short: 'p' },
    host: { type: 'string', short: 'H' },
    clean: { type: 'boolean' },
    clear: { type: 'boolean' },
    public: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
})

if (values.clear) {
  console.error('[dev] Use --clean to reset the local development databases.')
  process.exit(1)
}

if (values.help) {
  console.log('bun run dev --app admin|portal [--port PORT] [--host HOST] [--clean] [--public]')
  process.exit(0)
}

const root = resolve(import.meta.dir, '..')
const currentApp = process.cwd() === resolve(root, 'portal') ? 'portal' : 'admin'
const app = values.app ?? currentApp
if (app !== 'admin' && app !== 'portal') throw new Error('--app must be admin or portal')
const port = values.port ?? (app === 'admin' ? '3001' : '3000')
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('--port must be between 1 and 65535')

const cwd = resolve(root, app)
const host = values.host ?? (values.public ? '0.0.0.0' : 'localhost')
const prefix = app.toUpperCase()
const configured = process.env.ADMIN_MIGRATION_DATABASE_URL || process.env.PORTAL_MIGRATION_DATABASE_URL
  || process.env.ADMIN_DATABASE_URL || process.env.PORTAL_DATABASE_URL || process.env.ADMIN_PORTAL_DATABASE_URL
let env = process.env
if (values.clean && configured) {
  throw new Error('--clean requires launcher-managed PostgreSQL. Unset configured database URLs before resetting.')
}
if (!configured) {
  env = await localDevDatabase(root, { clean: values.clean ?? false })
  const seed = Bun.spawn(['bun', 'scripts/testing/seed-browser.ts', '--local'], { cwd: root, env, stdio: ['inherit', 'inherit', 'inherit'] })
  const code = await seed.exited
  if (code) process.exit(code)
}

const databaseUrl = env[prefix + '_DATABASE_URL']
const database = databaseUrl ? URL.parse(databaseUrl) : null
const loopback = ['localhost', '127.0.0.1', '[::1]']
const canPrefill = database
  && loopback.includes(database.hostname) && database.pathname === '/gcs_' + app + '_dev'
if (values.clean) {
  await Promise.all([
    rm(resolve(cwd, '.nuxt'), { recursive: true, force: true }),
    rm(resolve(cwd, 'node_modules/.cache/nuxt'), { recursive: true, force: true }),
  ])
}

const wildcard = host === '0.0.0.0' || host === '::'
const originFor = (name: string) => 'http://' + (name.includes(':') && !name.startsWith('[') ? '[' + name + ']' : name) + ':' + port
const origin = originFor(wildcard ? 'localhost' : host)
const addresses = wildcard ? Object.values(networkInterfaces()).flatMap(entries =>
  (entries ?? []).filter(entry => entry.family === 'IPv4' && !entry.internal).map(entry => entry.address),
) : []
const proxyDomain = process.env.DEV_PROXY_DOMAIN
if (proxyDomain && !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(proxyDomain)) {
  throw new Error('DEV_PROXY_DOMAIN must be a DNS name without a scheme or port')
}
const proxyOrigin = wildcard && proxyDomain ? ['https://' + port + '.' + proxyDomain] : []
const trustedOrigins = env !== process.env && !env[prefix + '_AUTH_URL'] && (wildcard || loopback.includes(host))
  ? [...[...loopback, ...addresses].map(originFor), ...proxyOrigin].join(',')
  : ''
const child = Bun.spawn(['bun', 'x', 'nuxt', 'dev', '--host', host, '--port', port], {
  cwd,
  env: { ...env, DEV_AUTH_ORIGINS: trustedOrigins, [prefix + '_AUTH_URL']: env[prefix + '_AUTH_URL'] ?? (env !== process.env ? origin : undefined), LOCAL_DEV_APP: canPrefill ? app : '' },
  stdio: ['inherit', 'inherit', 'inherit'],
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => child.kill(signal))
process.exitCode = await child.exited

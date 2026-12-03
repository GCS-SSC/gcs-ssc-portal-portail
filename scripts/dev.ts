import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    app: { type: 'string' },
    port: { type: 'string', short: 'p' },
    host: { type: 'string', short: 'H' },
    clean: { type: 'boolean' },
    public: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
})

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
if (values.clean) {
  await Promise.all([
    rm(resolve(cwd, '.nuxt'), { recursive: true, force: true }),
    rm(resolve(cwd, 'node_modules/.cache/nuxt'), { recursive: true, force: true }),
  ])
}

const child = Bun.spawn(['bun', 'x', 'nuxt', 'dev', '--host', values.host ?? (values.public ? '0.0.0.0' : 'localhost'), '--port', port], {
  cwd,
  stdio: ['inherit', 'inherit', 'inherit'],
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => child.kill(signal))
process.exitCode = await child.exited

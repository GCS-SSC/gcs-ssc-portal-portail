import { expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))

test('--clear directs developers to --clean', () => {
  const result = spawnSync('bun', ['scripts/dev.ts', '--clear'], { cwd: root, encoding: 'utf8' })
  expect(result.stderr).toContain('Use --clean to reset the local development databases')
  expect(result.status).toBe(1)
})

test.each(['ADMIN_DATABASE_URL', 'PORTAL_DATABASE_URL', 'ADMIN_PORTAL_DATABASE_URL', 'ADMIN_MIGRATION_DATABASE_URL', 'PORTAL_MIGRATION_DATABASE_URL'])(
  '--clean rejects a configured %s',
  (variable) => {
    const result = spawnSync('bun', ['scripts/dev.ts', '--app', 'admin', '--clean'], {
      cwd: root,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, [variable]: 'postgres://configured.invalid/db' },
    })
    expect(result.stderr).toContain('--clean requires launcher-managed PostgreSQL')
    expect(result.status).toBe(1)
  },
)

test('the launcher has no seed flag', () => {
  const result = spawnSync('bun', ['scripts/dev.ts', '--seed', '--help'], { cwd: root, encoding: 'utf8' })
  expect(result.stderr).toContain("Unknown option '--seed'")
  expect(result.status).toBe(1)
})

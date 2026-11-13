import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createSeedState } from '../app/domain/fixtures'

const origin = process.env.PORTAL_STATIC_ORIGIN ?? 'http://127.0.0.1:4173'
const paths = ['/', '/home', '/agreements', '/agreements/agreement-community', '/funding/opportunity-inclusive', '/submissions/submission-draft', '/submissions/browser-created-record', '/organizations', '/invitations/invite-river']
let checks = 0
const failures: string[] = []
function check(ok: boolean, message: string) { checks++; if (!ok) failures.push(message) }
for (const path of paths) {
  const response = await fetch(`${origin}${path}`)
  const html = await response.text()
  check(response.ok && response.headers.get('content-type')?.includes('text/html') === true, `${path} serves HTML successfully`)
  check(html.includes('__nuxt'), `${path} contains the Nuxt app mount`)
  for (const match of html.matchAll(/(?:src|href)="([^"#]+\.(?:js|css))"/g)) {
    const asset = match[1]
    if (!asset || asset.startsWith('http')) continue
    const assetResponse = await fetch(new URL(asset, `${origin}${path}`))
    check(assetResponse.ok, `${path} asset ${asset} loads`)
  }
}
check((await fetch(`${origin}/_nuxt/missing-asset.js`)).status === 404, 'Missing assets return 404 instead of the SPA shell')
check((await fetch(`${origin}/api/submissions`, { method: 'POST' })).status === 405, 'Static host accepts no application writes')
check(existsSync(resolve(import.meta.dir, '../.output/public/200.html')), 'SPA fallback artifact exists')
const seed = createSeedState()
const seededRoutes = [
  ...seed.agreements.map(record => `agreements/${record.id}`),
  ...seed.opportunities.map(record => `funding/${record.id}`),
  ...seed.bundles.map(record => `submissions/${record.id}`),
  ...seed.organizations.map(record => `organizations/${record.id}/settings`),
  ...seed.invitations.map(record => `invitations/${record.id}`),
]
for (const route of seededRoutes) check(existsSync(resolve(import.meta.dir, `../.output/public/${route}/index.html`)), `Seeded route ${route} has a generated entry`)
console.info(JSON.stringify({ checks, errors: failures.length, failures }, null, 2))
if (failures.length) process.exitCode = 1

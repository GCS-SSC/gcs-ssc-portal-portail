import { encodeRecordPath } from '@gcs-ssc-portal-portail/record-ids'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const origin = process.env.ADMIN_STATIC_ORIGIN ?? 'http://127.0.0.1:4174'
const seededPaths = [
  '/workspace',
  '/access',
  '/funding',
  '/portal-setup',
  '/forms/1001',
  '/forms/1002',
  '/forms/1003',
  '/forms/1004',
  '/forms/1005',
  '/organizations/901',
  '/organizations/902',
  '/organizations/903',
].map(encodeRecordPath)
const paths = ['/', '/forms', '/organizations', ...seededPaths, '/forms/browser-created-record', '/organizations/browser-created-record']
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
check((await fetch(`${origin}/api/forms`, { method: 'POST' })).status === 405, 'Static host accepts no application writes')
check(!existsSync(resolve(import.meta.dir, '../.output/public/preview/journey/index.html')), 'Journey map is absent from the static output')
check(existsSync(resolve(import.meta.dir, '../.output/public/200.html')), 'SPA fallback artifact exists')
for (const path of seededPaths) check(existsSync(resolve(import.meta.dir, `../.output/public/${path.slice(1)}/index.html`)), `Seeded route ${path} has a generated entry`)
console.info(JSON.stringify({ checks, errors: failures.length, failures }, null, 2))
if (failures.length) process.exitCode = 1

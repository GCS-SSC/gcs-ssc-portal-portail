import { existsSync, realpathSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const root = resolve(import.meta.dir, '../.output/public')
const port = Number(process.env.ADMIN_STATIC_PORT ?? '4174')
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('ADMIN_STATIC_PORT must be an integer from 1 to 65535.')
if (!existsSync(resolve(root, '200.html'))) throw new Error('Generate Administration before starting the static verification host.')
const realRoot = realpathSync(root)
const withinRoot = (path: string) => path === realRoot || path.startsWith(`${realRoot}${sep}`)

const server = Bun.serve({
  port,
  hostname: '127.0.0.1',
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Static files only', { status: 405 })
    let pathname: string
    try { pathname = decodeURIComponent(new URL(request.url).pathname) }
    catch { return new Response('Invalid path', { status: 400 }) }
    if (pathname.includes('\0') || pathname.includes('\\')) return new Response('Invalid path', { status: 400 })
    let path = resolve(root, `.${pathname}`)
    if (path !== root && !path.startsWith(`${root}${sep}`)) return new Response('Invalid path', { status: 400 })
    if (existsSync(path) && statSync(path).isDirectory()) path = resolve(path, 'index.html')
    if (!existsSync(path)) {
      if (pathname === '/_nuxt' || pathname.startsWith('/_nuxt/') || /\.[^/]+$/.test(pathname)) return new Response('File not found', { status: 404 })
      path = resolve(root, '200.html')
    }
    if (!withinRoot(realpathSync(path))) return new Response('Invalid path', { status: 400 })
    const file = Bun.file(path)
    return new Response(request.method === 'HEAD' ? null : file, { headers: { 'Content-Type': file.type || 'application/octet-stream', 'Cache-Control': 'no-store' } })
  },
})

console.info(`Administration static files and 200.html fallback: ${server.url}`)

import { existsSync, statSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const architecture = resolve(root, 'architecture')
const files = ['README.md', 'AGENTS.md', 'CODING_STANDARDS.md', 'deferred.md'].map(file => resolve(root, file))
for (const name of await readdir(architecture)) {
  if (name.endsWith('.md')) files.push(resolve(architecture, name))
}

const plaintext = (text: string) => text.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '')
const anchors = new Map<string, Set<string>>()
async function headings(file: string) {
  const existing = anchors.get(file)
  if (existing) return existing
  const values = new Set<string>()
  const contents = plaintext(await readFile(file, 'utf8'))
  for (const [, title] of contents.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const anchor = title.toLowerCase().trim().replace(/<[^>]*>|[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-')
    let unique = anchor
    for (let index = 1; values.has(unique); index += 1) unique = anchor + '-' + index
    values.add(unique)
  }
  for (const [, id] of contents.matchAll(/<(?:a|span)\s+(?:name|id)="([^"]+)"/g)) values.add(id)
  anchors.set(file, values)
  return values
}

const failures: string[] = []
let found = 0
for (const file of files) {
  const contents = plaintext(await readFile(file, 'utf8'))
  for (const [, href] of contents.matchAll(/\[[^\]\n]+\]\(([^\s)]+)\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) continue
    const [path, fragment] = href.split('#', 2)
    const target = path ? resolve(dirname(file), decodeURIComponent(path)) : file
    const reference = file.slice(root.length + 1) + ' -> ' + href
    found += 1
    if (!existsSync(target)) failures.push(reference)
    else if (fragment && statSync(target).isFile() && target.endsWith('.md') && !(await headings(target)).has(decodeURIComponent(fragment))) {
      failures.push(reference)
    }
  }
}

if (failures.length) {
  process.stderr.write('Broken documentation links:\n' + failures.join('\n') + '\n')
  process.exitCode = 1
} else {
  process.stdout.write(found + ' local documentation links resolved.\n')
}

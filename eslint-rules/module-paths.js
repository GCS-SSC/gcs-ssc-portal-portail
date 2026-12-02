import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

export const authorizationPackage = '@gcs-ssc-portal-portail/authorization'
export const apps = new Set(['admin', 'portal'])

export const sourcePath = filename => relative(root, filename).replaceAll('\\', '/')

export const isWithin = (path, directory) => path === directory || path.startsWith(`${directory}/`)

export const staticString = node => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked
}

export const propertyName = (key, computed) =>
  key.type === 'Identifier' && !computed ? key.name : staticString(key)

export const memberName = node => propertyName(node.property, node.computed)

export const resolveModule = (filename, specifier) => {
  const owner = sourcePath(filename).split('/')[0]
  const path = specifier.replace(/\?.*$/, '')
  if (path.startsWith('.') || path.startsWith('/')) return sourcePath(resolve(dirname(filename), path))
  if (!apps.has(owner)) return

  const [alias, ...segments] = specifier.split('/')
  const bases = { '~': 'app', '@': 'app', '~~': '', '@@': '', '#server': 'server', '#shared': 'shared' }
  if (Object.hasOwn(bases, alias)) return sourcePath(resolve(root, owner, bases[alias], segments.join('/').replace(/[?#].*$/, '')))
}

export const visitModuleSources = check => ({
  ImportDeclaration: node => check(node.source),
  ExportNamedDeclaration: node => check(node.source),
  ExportAllDeclaration: node => check(node.source),
  ImportExpression: node => check(node.source),
  TSExternalModuleReference: node => check(node.expression),
  TSImportType: node => check(node.source ?? node.argument),
  CallExpression: node => {
    if (node.callee.type === 'Identifier' && node.callee.name === 'require') check(node.arguments[0])
    if (node.callee.type !== 'MemberExpression' || !['glob', 'globEager'].includes(memberName(node.callee))) return
    if (node.callee.object.type !== 'MetaProperty' || node.callee.object.meta.name !== 'import') return

    const patterns = node.arguments[0]
    for (const pattern of patterns?.type === 'ArrayExpression' ? patterns.elements : [patterns]) check(pattern)
  }
})

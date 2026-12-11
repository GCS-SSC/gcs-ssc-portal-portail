import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'vue/compiler-sfc'
import { z } from 'zod'

const packageUrl = new URL(import.meta.resolve('@gcds-core/components/package.json'))
const packageInfo = z.object({ version: z.string(), customElements: z.string() }).parse(await Bun.file(packageUrl).json())
const manifest = z.object({
  modules: z.array(z.object({
    declarations: z.array(z.object({
      tagName: z.string().optional(),
      events: z.array(z.object({ name: z.string() })).default([]),
      attributes: z.array(z.object({
        name: z.string(),
        fieldName: z.string().optional(),
        type: z.object({ text: z.string() }).optional(),
      })).default([]),
    })).default([]),
  })),
}).parse(await Bun.file(new URL(packageInfo.customElements, packageUrl)).json())

const eventsByTag = new Map<string, Set<string>>()
const enumValuesByTag = new Map<string, Map<string, Set<string>>>()
for (const module of manifest.modules) {
  for (const declaration of module.declarations) {
    if (!declaration.tagName) continue
    eventsByTag.set(declaration.tagName, new Set(declaration.events.map(event => event.name)))
    const valuesByAttribute = new Map<string, Set<string>>()
    for (const attribute of declaration.attributes) {
      const text = attribute.type?.text.trim()
      // shortcut: only expanded, unescaped string unions; resolve aliases if installed metadata stops expanding them.
      if (!text || !/^"[^"\\\r\n]*"(?:\s*\|\s*"[^"\\\r\n]*")*$/.test(text)) continue
      const allowed = new Set(Array.from(text.matchAll(/"[^"\\\r\n]*"/g), value => value[0].slice(1, -1)))
      valuesByAttribute.set(attribute.name, allowed)
      if (attribute.fieldName) valuesByAttribute.set(attribute.fieldName, allowed)
    }
    enumValuesByTag.set(declaration.tagName, valuesByAttribute)
  }
}

type TemplateAst = NonNullable<NonNullable<ReturnType<typeof parse>['descriptor']['template']>['ast']>
const failures: string[] = []
let components = 0
let checkedEvents = 0
let checkedEnumValues = 0
let dynamicEnumBindingsSkipped = 0
let dynamicBindingsSkipped = 0

function checkTemplate(file: string, children: TemplateAst['children']) {
  for (const node of children) {
    if (!('tag' in node)) continue
    if (node.tag === 'component') dynamicBindingsSkipped++
    if (node.tag.startsWith('gcds-')) {
      components++
      const supported = eventsByTag.get(node.tag)
      const enums = enumValuesByTag.get(node.tag)
      if (!supported) failures.push(`${file}:${node.loc.start.line}: ${node.tag} is absent from installed GCDS ${packageInfo.version}.`)
      for (const prop of node.props) {
        if (!('arg' in prop)) {
          const allowed = enums?.get(prop.name)
          if (!allowed) continue
          checkedEnumValues++
          const value = prop.value?.content ?? ''
          if (!allowed.has(value)) failures.push(`${file}:${prop.loc.start.line}: <${node.tag}> ${prop.name}=${JSON.stringify(value)} is unsupported. Allowed values: ${[...allowed].join(', ')}.`)
          continue
        }
        if (prop.name === 'bind' && (!prop.arg || !('isStatic' in prop.arg) || !prop.arg.isStatic || enums?.has(prop.arg.content))) dynamicEnumBindingsSkipped++
        if (prop.name !== 'on') continue
        if (!prop.arg || !('isStatic' in prop.arg) || !prop.arg.isStatic) {
          dynamicBindingsSkipped++
          continue
        }
        const event = prop.arg.content
        if (!/^gcds/i.test(event)) continue
        checkedEvents++
        if (supported?.has(event)) continue
        const normalize = (name: string) => name.replace(/[-_]/g, '').toLowerCase()
        const correction = [...(supported ?? [])].find(name => normalize(name) === normalize(event))
        const guidance = correction ? `Use @${correction}; event names are case-sensitive.` : `Supported custom events: ${[...(supported ?? [])].join(', ') || '(none)'}.`
        failures.push(`${file}:${prop.loc.start.line}: <${node.tag}> does not emit ${event}. ${guidance}`)
      }
    }
    checkTemplate(file, node.children)
  }
}

const targets = process.argv.slice(2)
if (!targets.length) targets.push(
  fileURLToPath(new URL('../app/', import.meta.url)),
  fileURLToPath(new URL('../../shared/components/', import.meta.url)),
  fileURLToPath(new URL('../../packages/portal-portail-forms/src/components/', import.meta.url)),
)
const files = new Set<string>()
for (const target of targets) {
  const path = resolve(target)
  if ((await stat(path)).isDirectory()) {
    for await (const file of new Bun.Glob('**/*.vue').scan({ cwd: path, absolute: true })) files.add(file)
  } else if (path.endsWith('.vue')) files.add(path)
  else throw new Error(`Expected a Vue file or directory: ${path}`)
}
if (!files.size) throw new Error('No Vue files found; no GCDS bindings were checked.')

for (const file of [...files].sort()) {
  const { descriptor, errors } = parse(await Bun.file(file).text(), { filename: file })
  for (const error of errors) failures.push(`${file}: ${typeof error === 'string' ? error : error.message}`)
  if (descriptor.template?.lang && descriptor.template.lang !== 'html') {
    failures.push(`${file}: unsupported template language ${descriptor.template.lang}; bindings were not checked.`)
  } else if (descriptor.template?.src) {
    failures.push(`${file}: external template ${descriptor.template.src}; bindings were not checked.`)
  } else if (descriptor.template?.ast) checkTemplate(file, descriptor.template.ast.children)
}

console.info(JSON.stringify({ gcdsVersion: packageInfo.version, files: files.size, components, checkedEvents, checkedEnumValues, dynamicBindingsSkipped, dynamicEnumBindingsSkipped, errors: failures.length, failures }, null, 2))
if (failures.length) process.exitCode = 1

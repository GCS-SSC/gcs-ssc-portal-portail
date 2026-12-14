import { expect, test } from 'bun:test'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preProcessFile } from 'typescript'

const root = fileURLToPath(new URL('../../packages/portal-portail-forms/', import.meta.url))
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const source = resolve(root, 'src')
const files = readdirSync(source, { recursive: true, encoding: 'utf8' })

test('forms ships no Vue components', () => {
  expect(manifest.files).toEqual(['src', 'README.md'])
  expect(manifest.exports).toEqual({ '.': './src/index.ts', './money': './src/money.ts' })
  expect(files.filter(file => /\.vue$/i.test(file))).toEqual([])
})

test('forms declares only Zod as a dependency', () => {
  const dependencies = Object.keys({
    ...manifest.dependencies,
    ...manifest.optionalDependencies,
    ...manifest.peerDependencies,
    ...manifest.devDependencies
  })
  expect(dependencies).toEqual(['zod'])
})

function allowsImport(file: string, specifier: string) {
  if (/^zod(?:\/|$)/.test(specifier)) return true
  if (!specifier.startsWith('.') || /\.vue(?:$|\?)/i.test(specifier)) return false
  const path = relative(source, resolve(source, dirname(file), specifier))
  return !isAbsolute(path) && !path.startsWith('..')
}

test('forms source imports only local modules and Zod', () => {
  const violations = files.filter(file => /\.[cm]?[jt]sx?$/.test(file)).flatMap(file => {
    const contents = readFileSync(resolve(source, file), 'utf8')
    return preProcessFile(contents, true, true).importedFiles
      .filter(entry => !allowsImport(file, entry.fileName))
      .map(entry => [file, entry.fileName])
  })
  expect(violations).toEqual([])
})

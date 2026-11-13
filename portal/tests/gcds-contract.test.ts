import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const fixtures = await mkdtemp(join(tmpdir(), 'portal-gcds-contract-'))
const portalRoot = fileURLToPath(new URL('../', import.meta.url))
const checker = fileURLToPath(new URL('../scripts/check-gcds.ts', import.meta.url))
const reportSchema = z.object({
  gcdsVersion: z.string(), files: z.number(), components: z.number(),
  checkedEvents: z.number(), checkedEnumValues: z.number(),
  dynamicBindingsSkipped: z.number(), dynamicEnumBindingsSkipped: z.number(),
  errors: z.number(), failures: z.array(z.string()),
})

afterAll(() => rm(fixtures, { recursive: true, force: true }))

async function checkFixture({ name, template }: { name: string, template: string }) {
  const path = join(fixtures, `${name}.vue`)
  await Bun.write(path, template)
  const child = Bun.spawn([process.execPath, checker, path], { cwd: portalRoot, stdout: 'pipe', stderr: 'pipe' })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ])
  expect(stderr).toBe('')
  return { exitCode, report: reportSchema.parse(JSON.parse(stdout)) }
}

describe('installed GCDS contract command', () => {
  test('rejects the real former Previous button role with an actionable location', async () => {
    const result = await checkFixture({ name: 'old-previous', template: `<template>
      <gcds-button type="button" v-if="previousForm" button-role="tertiary" @gcdsClick="goToForm(previousForm.id)">{{ copy.previous }}</gcds-button>
    </template>` })
    expect(result.exitCode).toBe(1)
    expect(result.report).toMatchObject({ files: 1, checkedEnumValues: 2, checkedEvents: 1, errors: 1 })
    expect(result.report.failures[0]).toContain('old-previous.vue:2:')
    expect(result.report.failures[0]).toContain('button-role="tertiary"')
    for (const role of ['danger', 'primary', 'secondary', 'start']) expect(result.report.failures[0]).toContain(role)
  })

  test('rejects unsupported camel properties and empty enum attributes', async () => {
    const result = await checkFixture({ name: 'invalid-camel-and-empty', template: `<template>
      <gcds-button buttonRole="tertiary" />
      <gcds-button button-role />
    </template>` })
    expect(result.exitCode).toBe(1)
    expect(result.report).toMatchObject({ checkedEnumValues: 2, errors: 2 })
    expect(result.report.failures.join('\n')).toContain('buttonRole="tertiary"')
    expect(result.report.failures.join('\n')).toContain('button-role=""')
  })

  test('accepts supported roles, property spelling, spacing zero, and public events', async () => {
    const result = await checkFixture({ name: 'supported', template: `<template>
      <gcds-button button-role="start" />
      <gcds-button button-role="primary" />
      <gcds-button button-role="secondary" />
      <gcds-button buttonRole="danger" size="small" type="button" @gcdsClick.prevent="save" @click="nativeClick" />
      <gcds-heading tag="h2" margin-top="0" />
      <gcds-notice notice-role="info" notice-title-tag="h2" />
    </template>` })
    expect(result.exitCode).toBe(0)
    expect(result.report).toMatchObject({ checkedEnumValues: 10, checkedEvents: 1, errors: 0, failures: [] })
  })

  test('leaves native attributes, nonfinite types, and ordinary elements alone', async () => {
    const result = await checkFixture({ name: 'native-and-nonfinite', template: `<template>
      <gcds-button aria-label="tertiary" data-role="tertiary" role="status" />
      <gcds-input step="0.01" maxlength="30" value="tertiary" @change="nativeChange" />
      <button type="tertiary" @gcds-click="ordinaryEvent" />
    </template>` })
    expect(result.exitCode).toBe(0)
    expect(result.report).toMatchObject({ components: 2, checkedEnumValues: 0, checkedEvents: 0, errors: 0 })
  })

  test('counts dynamic enum values and unknown binding targets as unverified', async () => {
    const result = await checkFixture({ name: 'dynamic', template: `<template>
      <gcds-button :button-role="role" />
      <gcds-button :buttonRole="role" />
      <gcds-button :button-role="'tertiary'" />
      <gcds-button v-bind:[key]="value" />
      <gcds-button v-bind="props" :aria-label="label" />
      <gcds-button @[event]="listener" />
      <component :is="tag" />
    </template>` })
    expect(result.exitCode).toBe(0)
    expect(result.report).toMatchObject({
      checkedEnumValues: 0, checkedEvents: 0, dynamicEnumBindingsSkipped: 5, dynamicBindingsSkipped: 2, errors: 0,
    })
  })

  test.each([
    { name: 'old-event-casing', template: '<gcds-button @gcds-click="save" />', diagnostic: 'Use @gcdsClick' },
    { name: 'wrong-component-event', template: '<gcds-input @gcdsClick="save" />', diagnostic: 'does not emit gcdsClick' },
  ])('still rejects $name', async ({ name, template, diagnostic }) => {
    const result = await checkFixture({ name, template: `<template>${template}</template>` })
    expect(result.exitCode).toBe(1)
    expect(result.report).toMatchObject({ checkedEvents: 1, errors: 1 })
    expect(result.report.failures[0]).toContain(diagnostic)
  })

  test('still rejects an unknown GCDS component', async () => {
    const result = await checkFixture({ name: 'unknown-component', template: '<template><gcds-imaginary /></template>' })
    expect(result.exitCode).toBe(1)
    expect(result.report).toMatchObject({ components: 1, errors: 1 })
    expect(result.report.failures[0]).toContain('gcds-imaginary is absent from installed GCDS')
  })
})

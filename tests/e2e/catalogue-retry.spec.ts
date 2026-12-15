import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { button, monitor } from './helpers/application-rehearsal'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD } = process.env
test.skip(!origin || !DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
const idResponse = z.object({ id: z.string().regex(/^[1-9]\d*$/) })
const catalogueRecords = z.array(z.looseObject({ id: z.string(), title: z.object({ en: z.string(), fr: z.string() }) }))
const fundingCatalogue = z.object({ revision: z.number(), records: catalogueRecords })
const fundingCatalogueWrite = z.object({ expectedRevision: z.number(), records: catalogueRecords })
const failure = 'gcds-error-message[message-id="admin-request-error"]'

async function storedRecords(owner: 'admin' | 'portal', agencyId: string) {
  const connectionString = process.env[owner.toUpperCase() + '_MIGRATION_DATABASE_URL']
  if (!connectionString || new URL(connectionString).pathname !== '/gcs_' + owner + '_demo') {
    throw new Error('Requires the disposable PostgreSQL browser harness')
  }
  const db = new Kysely<{
    'business.funding_records': { agency_id: string; revision: number; record: unknown }
    'business.manual_funding': { agency_id: string; revision: number; records: unknown }
  }>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }) })
  try {
    if (owner === 'portal') {
      return await db.selectFrom('business.funding_records').select(['revision', 'record'])
        .where('agency_id', '=', agencyId).orderBy('revision').execute()
    }
    return await db.selectFrom('business.manual_funding').select(['revision', 'records'])
      .where('agency_id', '=', agencyId).execute()
  } finally {
    await db.destroy()
  }
}

async function agency(page: Page) {
  if (!origin || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
  const headers = { origin }
  await expect(await page.request.post(origin + '/v1/auth/sign-in/email', {
    headers, data: { email: 'demo-admin@example.test', password: DEMO_PASSWORD },
  })).toBeOK()
  const created = await page.request.post(origin + '/v1/access/agencies', {
    headers, data: { name: { en: 'Fictional Housing Agency', fr: 'Agence fictive du logement' }, acronym: 'FHA', source: 'manual' },
  })
  await expect(created).toBeOK()
  const { id } = idResponse.parse(await created.json())
  const api = origin + '/v1/business/agencies/' + id
  const catalogue = api + '/catalogue'
  const funding = origin + '/funding?agency=' + routeRecordId('agency', id)
  async function read() {
    const response = await page.request.get(catalogue)
    await expect(response).toBeOK()
    return fundingCatalogue.parse(await response.json())
  }
  async function allocate() {
    const response = await page.request.post(api + '/record-ids', { headers, data: {} })
    await expect(response).toBeOK()
    return idResponse.parse(await response.json()).id
  }
  return { agencyId: id, api, catalogue, funding, read, allocate, headers }
}

async function intercept(page: Page, catalogue: string) {
  const errors = monitor(page)
  const writes: string[] = []
  let allocations = 0
  let reads = 0
  let lose: 'before' | 'after' | undefined
  page.on('request', request => {
    if (request.url() === catalogue.replace(/catalogue$/, 'record-ids')) allocations++
  })
  await page.route(catalogue, async route => {
    if (route.request().method() === 'GET') {
      reads++
      return route.continue()
    }
    writes.push(route.request().postData() ?? '')
    if (!lose) return route.continue()
    const commit = lose === 'after'
    lose = undefined
    if (commit) await expect(await route.fetch()).toBeOK()
    await route.abort('failed')
  })
  async function interruptSave(label: string, when: 'before' | 'after' = 'after') {
    lose = when
    const failed = page.waitForEvent('requestfailed', request => request.url() === catalogue && request.method() === 'PUT')
    await button(page, label).press('Enter')
    await failed
    await expect(page.locator(failure)).toBeVisible()
    const body = writes.at(-1)!
    return { ...fundingCatalogueWrite.parse(JSON.parse(body)), body, allocations, reads }
  }
  async function retry(label: string, first: Awaited<ReturnType<typeof interruptSave>>, status = 200) {
    const response = page.waitForResponse(item => item.url() === catalogue && item.request().method() === 'PUT')
    await button(page, label).press('Enter')
    const result = await response
    expect(writes.at(-1)).toBe(first.body)
    expect({ allocations, reads }).toEqual({ allocations: first.allocations, reads: first.reads })
    expect(result.status()).toBe(status)
  }
  function checkErrors() {
    expect(errors.filter(error => error !== 'PUT ' + catalogue && error !== '409 ' + catalogue
      && !/^Failed to load resource: (net::ERR_FAILED|the server responded with a status of 409)/.test(error))).toEqual([])
  }
  return { interruptSave, retry, checkErrors, writes }
}

async function titles(page: Page, en: string, fr: string) {
  const english = page.locator('gcds-input input#funding-title-en')
  await expect(english).toBeFocused()
  await english.fill(en)
  await page.locator('gcds-input input#funding-title-fr').fill(fr)
}

test('the first program and its first stream reopen once after lost responses', async ({ page, request }) => {
  const { agencyId, funding, catalogue, read, headers } = await agency(page)
  const { interruptSave, retry, checkErrors, writes } = await intercept(page, catalogue)
  await page.goto(pageUrl(funding + '&view=catalogue'))
  await button(page, 'Add record · Program').press('Enter')
  await titles(page, 'Housing', 'Logement')
  await button(page, 'Save record').press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Enter a description in both languages.')
  expect(writes).toHaveLength(0)
  await page.getByRole('textbox', { name: 'English description' }).fill('Accessible homes')
  await page.getByRole('textbox', { name: 'French description' }).fill('Logements accessibles')
  const first = await interruptSave('Save record')
  expect(first.expectedRevision).toBe(0)
  expect(first.allocations).toBe(1)
  expect(await read()).toEqual({ revision: 1, records: first.records })
  const invalid = await page.request.put(catalogue, { headers, data: { expectedRevision: 0, records: [...first.records, ...first.records] } })
  expect(invalid.status()).toBe(400)
  const denied = await request.put(catalogue, { headers, data: { expectedRevision: 0, records: first.records } })
  expect(denied.status()).toBe(401)
  await retry('Save record', first)
  const id = first.records[0]!.id
  await expect(page).toHaveURL(url => url.searchParams.get('record') === routeRecordId('record', id))
  await expect(page.getByRole('heading', { name: 'Housing', exact: true })).toBeVisible()
  await page.reload()
  await button(page, 'Add record · Stream').press('Enter')
  await titles(page, 'Repairs', 'Réparations')
  const child = await interruptSave('Save record')
  await retry('Save record', child)
  await expect(page.getByRole('link', { name: 'Repairs' })).toHaveCount(1)
  expect(await read()).toEqual({ revision: 2, records: child.records })
  expect(await storedRecords('portal', agencyId)).toEqual([
    { revision: 1, record: first.records[0] }, { revision: 2, record: child.records[1] },
  ])
  expect(child.records).toHaveLength(2)
  expect(child.records[1]).toMatchObject({ kind: 'stream', parentId: id })
  await page.reload()
  await expect(page.getByRole('link', { name: 'Repairs' })).toHaveCount(1)
  checkErrors()
  for (const record of [id, routeRecordId('agency', id)]) {
    expect((await page.goto(pageUrl(funding + '&record=' + record)))?.status()).toBe(404)
  }
})

test('French budget and first line retries keep the selected year, allocation and cents', async ({ page }) => {
  const { agencyId, api, funding, catalogue, read, allocate, headers } = await agency(page)
  const program = await allocate()
  const stream = await allocate()
  const agreement = await allocate()
  const category = await allocate()
  const title = { en: 'Homes', fr: 'Maisons' }
  const records = [
    { id: program, kind: 'program', parentId: null, title, description: title, amountCents: null },
    { id: stream, kind: 'stream', parentId: program, title, amountCents: null },
    { id: agreement, kind: 'agreement', parentId: stream, title, amountCents: null },
  ]
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 0, records } })).toBeOK()
  const cost = { id: category, kind: 'streamCategory', parentId: stream, title: { en: 'Tools', fr: 'Outils' }, amountCents: null }
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 1, records: [...records, cost] } })).toBeOK()
  await expect(await page.request.post(api + '/fiscal-years', {
    headers, data: { year: 2028, label: '2028–29', periodStart: '2028-04' },
  })).toBeOK()
  const { interruptSave, retry, checkErrors } = await intercept(page, catalogue)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(pageUrl(funding + '&record=' + routeRecordId('record', agreement) + '&section=budget', 'fr'))
  const add = button(page, 'Ajouter un budget')
  await expect(add).toBeEnabled()
  await add.press('Enter')
  await titles(page, 'Annual costs', 'Coûts annuels')
  await page.locator('gcds-select select#funding-fiscal-year').selectOption('2028')
  const save = 'Enregistrer le dossier'
  const year = await interruptSave(save)
  await retry(save, year)
  const budget = year.records.at(-1)!
  await expect(page).toHaveURL(url => url.searchParams.get('budget') === routeRecordId('record', budget.id))
  const addLine = button(page, 'Ajouter un poste budgétaire')
  await addLine.press('Enter')
  await titles(page, 'Saw', 'Scie')
  await page.locator('gcds-input input#funding-amount').fill('125,50')
  const line = await interruptSave(save)
  expect(line.allocations - year.allocations).toBe(2)
  expect(line.records.slice(-2)).toMatchObject([
    { kind: 'category', streamCategoryId: category, parentId: budget.id },
    { kind: 'lineItem', parentId: line.records.at(-2)!.id, amountCents: 12550 },
  ])
  const nav = page.getByRole('navigation', { name: 'Navigation de l’entente' })
  await nav.getByRole('link', { name: 'Profil' }).press('Enter')
  await button(page.getByRole('dialog'), 'Annuler').press('Enter')
  await retry(save, line)
  await expect(addLine).toBeFocused()
  await page.reload()
  await expect(page.getByRole('row', { name: /Scie/ })).toHaveCount(1)
  await expect(page.locator('.budget-total dd')).toHaveText(/125,50\s*\$/)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  expect(await read()).toEqual({ revision: 4, records: line.records })
  expect(await storedRecords('admin', agencyId)).toEqual([{ revision: 4, records: line.records.slice(3) }])
  await addLine.press('Enter')
  await titles(page, 'Hammer', 'Marteau')
  await page.locator('gcds-input input#funding-amount').fill('0')
  const discarded = await interruptSave(save, 'before')
  const edited = line.records.map(item => item.id === budget.id ? { ...item, title: { en: 'Costs', fr: 'Coûts' } } : item)
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 4, records: edited } })).toBeOK()
  await retry(save, discarded, 409)
  await expect(page.getByRole('alert')).toContainText('Rechargez le catalogue pour vérifier ce poste')
  await button(page, 'Recharger le catalogue').press('Enter')
  await expect(page.getByRole('region', { name: 'Coûts', exact: true })).toBeVisible()
  await expect(page.locator('gcds-input input#funding-title-fr')).toHaveValue('Marteau')
  await expect(page.locator(failure)).toHaveCount(0)
  await nav.getByRole('link', { name: 'Profil' }).press('Enter')
  await button(page.getByRole('dialog'), 'Abandonner les modifications').press('Enter')
  await expect(nav.getByRole('link', { name: 'Profil' })).toHaveAttribute('aria-current', 'page')
  await nav.getByRole('link', { name: 'Budget' }).press('Enter')
  await addLine.press('Enter')
  await titles(page, 'Hammer', 'Marteau')
  await page.locator('gcds-input input#funding-amount').fill('0')
  const hammer = await interruptSave(save)
  const next = await read()
  expect(next.revision).toBe(6)
  expect(next.records.at(-1)?.id).not.toBe(discarded.records.at(-1)?.id)
  expect(next.records.at(-1)?.parentId).toBe(line.records.at(-2)?.id)
  expect(next.records.filter(item => item.kind === 'category')).toHaveLength(1)
  const changed = next.records.map(item => item.id === category ? { ...item, title: { en: 'Equipment', fr: 'Équipement' } } : item)
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 6, records: changed } })).toBeOK()
  await retry(save, hammer, 409)
  await button(page, 'Recharger le catalogue').press('Enter')
  await expect(page.getByRole('row', { name: /Équipement.*Marteau/ })).toHaveCount(1)
  await expect(button(page, save)).toHaveCount(0)
  expect(await read()).toEqual({ revision: 7, records: changed })
  checkErrors()
})

test('editing and dismissing invalidate retries while an intervening revision still requires reload', async ({ page }) => {
  const { funding, catalogue, read, headers } = await agency(page)
  const { interruptSave, retry, checkErrors } = await intercept(page, catalogue)
  await page.goto(pageUrl(funding + '&view=catalogue'))
  const add = button(page, 'Add record · Program')
  async function open() {
    await add.press('Enter')
    await titles(page, 'Housing', 'Logement')
    await page.getByRole('textbox', { name: 'English description' }).fill('Accessible homes')
    await page.getByRole('textbox', { name: 'French description' }).fill('Logements accessibles')
  }
  await open()
  const cancelled = await interruptSave('Save record', 'before')
  await page.keyboard.press('Escape')
  await expect(add).toBeFocused()
  await open()
  const reopened = await interruptSave('Save record', 'before')
  expect(reopened.records[0]?.id).not.toBe(cancelled.records[0]?.id)
  const description = page.getByRole('textbox', { name: 'French description' })
  await description.fill('Brouillon')
  await description.fill('Logements accessibles')
  const committed = await interruptSave('Save record')
  expect(committed.records[0]?.id).not.toBe(reopened.records[0]?.id)
  const records = committed.records.map(record => ({ ...record, title: { ...record.title, en: 'Updated housing' } }))
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 1, records } })).toBeOK()
  await retry('Save record', committed, 409)
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('reload the catalogue')
  const cancel = button(page.getByRole('dialog'), 'Cancel')
  await expect(cancel).toBeEnabled()
  await cancel.press('Enter')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(add).toBeFocused()
  await button(page, 'Reload catalogue').press('Enter')
  await expect(page.getByRole('heading', { name: 'Updated housing', exact: true })).toBeVisible()
  expect(await read()).toEqual({ revision: 2, records })
  checkErrors()
})

for (const exit of ['save', 'cancel']) {
  test('a line stays in its original default year after a conflicting earlier budget and ' + exit, async ({ page }) => {
    const { funding, api, catalogue, read, allocate, headers } = await agency(page)
    const [program, stream, agreement, cost, budget, earlier] = await Promise.all(Array.from({ length: 6 }, allocate))
    const title = { en: 'Homes', fr: 'Maisons' }
    const records = [
      { id: program, kind: 'program', parentId: null, title, description: title, amountCents: null },
      { id: stream, kind: 'stream', parentId: program, title, amountCents: null },
      { id: agreement, kind: 'agreement', parentId: stream, title, amountCents: null },
      { id: cost, kind: 'streamCategory', parentId: stream, title, amountCents: null },
      { id: budget, kind: 'budget', parentId: agreement, fiscalYear: 2028, title, amountCents: null },
    ]
    const definition = (year: number) => ({ year, label: String(year), periodStart: year + '-04' })
    for (const year of [2027, 2028]) {
      await expect(await page.request.post(api + '/fiscal-years', { headers, data: definition(year) })).toBeOK()
    }
    await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 0, records: records.slice(0, 3) } })).toBeOK()
    await expect(await page.request.put(catalogue, {
      headers, data: { expectedRevision: 1, records, expectedFiscalYears: [definition(2028)] },
    })).toBeOK()
    const { interruptSave, retry, checkErrors } = await intercept(page, catalogue)
    await page.goto(pageUrl(funding + '&record=' + routeRecordId('record', agreement!) + '&section=budget'))
    const add = button(page, 'Add line item')
    await add.press('Enter')
    await titles(page, 'Materials', 'Matériaux')
    const amount = page.locator('gcds-input input#funding-amount')
    await amount.fill('12.50')
    const sent = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    await page.route(catalogue, async route => {
      if (route.request().method() === 'PUT') {
        sent.resolve()
        await release.promise
      }
      await route.fallback()
    })
    const saving = interruptSave('Save record', 'before')
    await sent.promise
    try {
      await amount.focus()
      await expect.soft(amount).not.toBeFocused()
    } finally {
      release.resolve()
    }
    const first = await saving
    const added = { id: earlier, kind: 'budget', parentId: agreement, fiscalYear: 2027, title, amountCents: null }
    await expect(await page.request.put(catalogue, {
      headers, data: { expectedRevision: 2, records: [...records, added], expectedFiscalYears: [definition(2027)] },
    })).toBeOK()
    await retry('Save record', first, 409)
    await expect(page.getByRole('alert')).toContainText('Reload the catalogue to review this line')
    if (exit === 'cancel') await amount.fill('12.51')
    await button(page, 'Reload catalogue').press('Enter')
    await expect(page.getByRole('link', { name: '2027–2028' })).toBeVisible()
    await expect.soft(page.locator(failure)).toHaveCount(0)
    await expect.soft(page.getByRole('link', { name: '2028–2029' })).toHaveAttribute('aria-current', 'page')
    await expect(amount).toHaveValue(exit === 'save' ? '12.50' : '12.51')
    if (exit === 'cancel') {
      await button(page, 'Cancel').press('Enter')
      await expect(add).toBeFocused()
      expect((await read()).revision).toBe(3)
    } else {
      await button(page, 'Save record').press('Enter')
      await expect(page.getByRole('row', { name: /Materials/ })).toBeVisible()
      const settled = await read()
      expect(settled.revision).toBe(4)
      expect(settled.records.slice(-2)).toMatchObject([
        { kind: 'category', parentId: budget, streamCategoryId: cost },
        { kind: 'lineItem', parentId: settled.records.at(-2)!.id, amountCents: 1250 },
      ])
      await page.reload()
      await expect(page.getByRole('row', { name: /Materials/ })).toBeVisible()
    }
    checkErrors()
  })
}

async function agreementCatalogue(page: Page) {
  const workspace = await agency(page)
  const { allocate, catalogue, api, headers, funding } = workspace
  const program = await allocate()
  const stream = await allocate()
  const agreement = await allocate()
  const title = { en: 'Home repairs', fr: 'Réparations' }
  const records = [
    { id: program, kind: 'program', parentId: null, title, description: title, amountCents: null },
    { id: stream, kind: 'stream', parentId: program, title, amountCents: null },
    { id: agreement, kind: 'agreement', parentId: stream, title, amountCents: null },
  ]
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 0, records } })).toBeOK()
  const year = { year: 2028, label: '2028–29', periodStart: '2028-04' }
  await expect(await page.request.post(api + '/fiscal-years', { headers, data: year })).toBeOK()
  const budgetUrl = funding + '&record=' + routeRecordId('record', agreement) + '&section=budget'
  const costsUrl = funding + '&record=' + routeRecordId('record', stream) + '&section=cost-categories'
  return { ...workspace, stream, agreement, records, budgetUrl, costsUrl, year }
}

for (const locale of ['en', 'fr'] as const) {
  test('concurrent deletion conflicts with edits to budget lines and stream costs in ' + locale, async ({ page }) => {
    const fr = locale === 'fr'
    await page.setViewportSize({ width: fr ? 375 : 1280, height: 900 })
    const { allocate, catalogue, headers, read, records, stream, agreement, budgetUrl, costsUrl, year } = await agreementCatalogue(page)
    const budget = await allocate()
    const category = await allocate()
    const group = await allocate()
    const title = { en: 'Equipment', fr: 'Équipement' }
    const line = { id: await allocate(), kind: 'lineItem', parentId: group, title: { en: 'Saw', fr: 'Scie' }, amountCents: 1250 }
    const cost = { id: await allocate(), kind: 'streamCategory', parentId: stream, title: { en: 'Labour', fr: 'Travail' }, amountCents: null }
    const item = { id: await allocate(), kind: 'streamLineItem', parentId: cost.id, title: { en: 'Setup', fr: 'Montage' }, amountCents: null }
    const initial = [
      ...records, { id: budget, kind: 'budget', parentId: agreement, title, amountCents: null, fiscalYear: 2028 },
      { id: category, kind: 'streamCategory', parentId: stream, title, amountCents: null },
      { id: group, kind: 'category', parentId: budget, title, amountCents: null, streamCategoryId: category },
      line, cost, item,
    ]
    await expect(await page.request.put(catalogue, {
      headers, data: { expectedRevision: 1, records: initial, expectedFiscalYears: [year] },
    })).toBeOK()
    const errors = monitor(page)
    const mutations: string[] = []
    page.on('request', request => {
      if (request.method() !== 'GET' && /\/(catalogue|record-ids)$/.test(request.url())) mutations.push(request.url())
    })
    for (const target of [line, item, cost]) {
      const inline = target === line
      await page.goto(pageUrl(inline ? budgetUrl : costsUrl, locale))
      const action = inline ? fr ? 'Modifier le dossier' : 'Edit record' : fr ? 'Modifier' : 'Edit'
      const opener = button(page, action + ' · ' + target.title[locale])
      await opener.press('Enter')
      await titles(page, 'Revised', 'Révisé')
      const before = await read()
      const remaining = before.records.filter(record => record.id !== target.id)
      await expect(await page.request.put(catalogue, {
        headers, data: { expectedRevision: before.revision, records: remaining },
      })).toBeOK()
      const save = button(page, fr ? 'Enregistrer le dossier' : 'Save record')
      const reload = button(page, fr ? 'Recharger le catalogue' : 'Reload catalogue')
      const cancel = button(page, fr ? 'Annuler' : 'Cancel')
      await save.press('Enter')
      await expect(page.getByRole('alert')).toContainText(fr ? /rechargez le catalogue/i : /reload the catalogue/i)
      await expect(page.locator('gcds-input input#funding-title-fr')).toHaveValue('Révisé')
      await expect(cancel).toBeEnabled()
      if (inline && fr) {
        await reload.press('Enter')
        await expect(opener).toHaveCount(0)
        await expect(page.getByRole('alert')).toHaveCount(0)
        await expect(page.locator('gcds-input input#funding-title-en')).toHaveValue('Revised')
        await save.press('Enter')
        await expect(page.getByRole('alert')).toContainText('Rechargez le catalogue')
        await expect(cancel).toBeEnabled()
        await cancel.press('Enter')
        await expect(page.locator('#agreement-budget-heading')).toBeFocused()
      } else {
        if (inline || fr) await cancel.press('Enter')
        else await page.keyboard.press('Escape')
        await expect(opener).toBeFocused()
        await reload.press('Enter')
        await expect(reload).toHaveCount(0)
        await expect(opener).toHaveCount(0)
      }
      await page.reload()
      await expect(page.getByRole('heading', { level: 1, name: fr ? 'Réparations' : 'Home repairs' })).toBeVisible()
      await expect(opener).toHaveCount(0)
      expect(await read()).toEqual({ revision: before.revision + 1, records: remaining })
      expect(mutations).toEqual([])
    }
    expect(errors).toEqual([])
  })
}

async function seedUnassignedBudget(agencyId: string, budget: object) {
  const connectionString = process.env.ADMIN_MIGRATION_DATABASE_URL
  if (!connectionString || new URL(connectionString).pathname !== '/gcs_admin_demo') {
    throw new Error('Requires the disposable PostgreSQL browser harness')
  }
  const db = new Kysely<{
    'business.manual_funding': { agency_id: string; revision: number; records: string }
  }>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }) })
  try {
    await db.insertInto('business.manual_funding').values({
      agency_id: agencyId, revision: 2, records: JSON.stringify([budget]),
    }).execute()
  } finally {
    await db.destroy()
  }
}

for (const locale of ['en', 'fr'] as const) {
  test('a replaced fiscal year requires review before assigning a budget in ' + locale, async ({ page }) => {
    const fr = locale === 'fr'
    await page.setViewportSize({ width: fr ? 375 : 1280, height: 900 })
    const { api, agencyId, allocate, catalogue, headers, read, agreement, budgetUrl, year } = await agreementCatalogue(page)
    const title = { en: 'Annual plan', fr: 'Plan annuel' }
    const unassigned = fr ? await allocate() : undefined
    if (unassigned) await seedUnassignedBudget(agencyId, {
      id: unassigned, kind: 'budget', parentId: agreement, title, amountCents: null,
    })
    const before = await read()
    const errors = monitor(page)
    const years = api + '/fiscal-years'
    const replacement = { ...year, periodStart: '2028-07' }
    await page.goto(pageUrl(budgetUrl, locale))
    const opener = button(page, fr ? title.fr : 'Add budget')
    const dialog = page.getByRole('dialog')
    const select = dialog.getByRole('combobox')
    const option = select.locator('option[value="2028"]')
    const save = button(dialog, fr ? 'Enregistrer le dossier' : 'Save record')
    async function open() {
      await expect(opener).toBeEnabled()
      await opener.press('Enter')
      await titles(page, title.en, title.fr)
    }
    await open()
    await select.selectOption('2028')
    await expect(await page.request.delete(years, { headers, data: year })).toBeOK()
    await expect(await page.request.post(years, { headers, data: replacement })).toBeOK()
    const response = page.waitForResponse(result => result.url() === catalogue && result.request().method() === 'PUT')
    await save.press('Enter')
    const rejected = await response
    expect(rejected.status()).toBe(409)
    expect(rejected.request().postDataJSON().expectedFiscalYears).toEqual([year])
    await expect(dialog.getByRole('alert')).toContainText(fr ? 'rechargez le catalogue' : 'reload the catalogue')
    await expect(select).toHaveValue('2028')
    await expect(option).toContainText(fr ? 'avril 2028' : 'April 2028')
    await expect(dialog.locator('input#funding-title-en')).toHaveValue(title.en)
    expect(await read()).toEqual(before)
    await page.keyboard.press('Escape')
    await expect(opener).toBeFocused()
    if (fr) await page.route(years, route => route.fulfill({ status: 503 }), { times: 1 })
    await button(page, fr ? 'Recharger le catalogue' : 'Reload catalogue').press('Enter')
    if (fr) {
      await expect(page.getByText('Impossible de charger les exercices financiers.')).toBeVisible()
      await expect(opener).toBeDisabled()
      await button(page, 'Réessayer').press('Enter')
    }
    await expect(page.locator('#agreement-budget-heading')).toBeFocused()
    await open()
    await expect(select).toHaveValue('')
    await expect(option).toContainText(fr ? 'juillet 2028' : 'July 2028')
    await select.selectOption('2028')
    const committed = page.waitForResponse(result => result.url() === catalogue && result.request().method() === 'PUT')
    await save.press('Enter')
    const saved = await committed
    expect(saved.status()).toBe(200)
    const command = saved.request().postDataJSON()
    expect(command.expectedFiscalYears).toEqual([replacement])
    await expect(dialog).toBeHidden()
    const after = await read()
    expect(after.revision).toBe(before.revision + 1)
    const budgets = after.records.filter(record => record.kind === 'budget')
    expect(budgets).toHaveLength(1)
    expect(budgets[0]).toMatchObject({ title, fiscalYear: 2028 })
    if (unassigned) expect(budgets[0]?.id).toBe(unassigned)
    await expect(await page.request.put(catalogue, { headers, data: command })).toBeOK()
    expect((await page.request.put(catalogue, { headers, data: { ...command, expectedFiscalYears: [year] } })).status()).toBe(409)
    expect(await read()).toEqual(after)
    await page.reload()
    await expect(page.getByRole('link', { name: '2028–2029' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('region', { name: title[locale], exact: true })).toBeVisible()
    expect(errors.filter(error => error !== '409 ' + catalogue && error !== '503 ' + years && !/status of (409|503)/.test(error))).toEqual([])
  })
}

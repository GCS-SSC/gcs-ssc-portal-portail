import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { Pool } from 'pg'
import { routeRecordId } from 'portal-portail-record-ids'
import { nanoid } from 'nanoid'
import { z } from 'zod'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD: password, ADMIN_MIGRATION_DATABASE_URL: connectionString } = process.env
const access = origin + '/en/access'
const agency = routeRecordId('agency', '1301')
const id = z.object({ id: z.string() })
const input = (page: Page, field: string) => page.locator('gcds-input input#access-' + field)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })

async function write(page: Page, path: string, method: 'POST' | 'PUT', data: object, status = 200) {
  if (!origin) throw new Error('Missing Admin origin')
  const response = await page.request.fetch(origin + '/v1/' + path, { method, headers: { origin }, data })
  expect(response.status(), path).toBe(status)
  return response
}

async function login(page: Page, email = 'demo-admin@example.test') {
  await write(page, 'auth/sign-in/email', 'POST', { email, password })
}

async function staffAccount(page: Page) {
  const email = 'access-' + nanoid(8).toLowerCase() + '@example.test'
  const response = await write(page, 'access/accounts', 'POST', { name: 'Fictional Officer', email, password }, 201)
  return { email, userId: id.parse(await response.json()).id }
}

const original = { acronym: 'FRB', name: { en: 'Fictional River Board', fr: 'Conseil fictif du fleuve' } }
async function newAgency(page: Page) {
  const response = await write(page, 'access/agencies', 'POST', { ...original, source: 'connected' }, 201)
  return id.parse(await response.json()).id
}

const db = new Pool({ connectionString })
test.skip(!origin || !password || !connectionString, 'Run with the seeded PostgreSQL browser harness.')
test.afterAll(async () => { await db.end() })
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
  const errors = (await page.consoleMessages()).filter(message => message.type() === 'error').map(message => message.text())
  expect(errors.filter(text => !/Failed to load resource.*(503|409)/.test(text))).toEqual([])
  expect((await page.requests()).filter(request => request.failure() && request.failure()?.errorText !== 'net::ERR_ABORTED')
    .map(request => request.url())).toEqual([])
})

test('root corrects only the named agency and can discard, recover and retry in French', async ({ page, browser }) => {
  await login(page)
  const agencyId = await newAgency(page)
  const { userId, email } = await staffAccount(page)
  await write(page, 'access/grants', 'PUT', { agencyId, userId, role: 'editor' })
  const other = async () => (await db.query("SELECT * FROM admin_agency WHERE id = '1301'")).rows
  const before = await other()
  const reference = routeRecordId('agency', agencyId)
  const target = access + '?view=edit-agency&agency=' + reference
  const row = page.locator('.access-records li').filter({ hasText: reference })
  const edit = row.getByRole('link', { name: 'Edit · ' + original.name.en, exact: true })
  const acronym = input(page, 'agency-acronym')
  const english = input(page, 'agency-en')
  const french = input(page, 'agency-fr')
  await page.goto(access)
  await expect(edit).toHaveAttribute('href', new URL(target).pathname + new URL(target).search)
  await edit.press('Enter')
  await expect(page.getByRole('heading', { name: 'Edit funding agency' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
  await edit.press('Enter')
  await expect(acronym).toHaveValue('FRB')
  await expect(english).toHaveValue(original.name.en)
  await expect(french).toHaveValue(original.name.fr)
  await expect(page.locator('form')).toContainText('Connected')
  await expect(page.locator('#access-agency-source')).toHaveCount(0)
  await english.fill('Cancelled')
  await link(page, 'Cancel').press('Enter')
  await expect(edit).toBeFocused()
  await edit.press('Enter')
  await expect(english).toHaveValue(original.name.en)
  await english.press('Escape')
  await expect(edit).toBeFocused()
  await page.goto(target)
  await page.reload()
  await expect(english).toHaveValue(original.name.en)
  await english.fill('Temporary change')
  await link(page, 'Staff accounts').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(english).toHaveValue('Temporary change')
  await link(page, 'Staff accounts').press('Enter')
  await button(page, 'Discard changes').press('Enter')
  await expect(input(page, 'email')).toBeVisible()
  await page.goBack()
  await expect(english).toHaveValue(original.name.en)
  await english.fill('  Fictional River Commission  ')
  await french.fill('   ')
  await button(page, 'Save changes').press('Enter')
  await expect(french).toBeFocused()
  await expect(page.locator('form gcds-error-message').first()).toBeVisible()
  await french.fill('Commission fictive du fleuve')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.getByRole('link', { name: /^fr$/i }).press('Enter')
  await expect(english).toHaveValue('  Fictional River Commission  ')
  await acronym.fill('FRC')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  const save = button(page, 'Enregistrer les modifications')
  await page.route('**/v1/access/agencies/' + agencyId, route => route.fulfill({ status: 503 }), { times: 1 })
  await save.press('Enter')
  await expect(page.getByText(/Impossible de terminer la demande/)).toBeVisible()
  await expect(page.locator('form [role="alert"][tabindex]')).toBeFocused()
  await expect(save).toBeEnabled()
  await expect(acronym).toHaveValue('FRC')
  await page.route('**/v1/access/me', route => route.fulfill({ status: 503 }), { times: 1 })
  await save.press('Enter')
  await expect(row.getByRole('link', { name: 'Modifier · Commission fictive du fleuve', exact: true })).toBeFocused()
  await expect(page.getByText('Organisme de financement modifié.')).toBeVisible()
  await button(page, 'Réessayer').press('Enter')
  await expect(page.locator('gcds-error-message')).toHaveCount(0)
  expect((await db.query(`SELECT id, acronym, name_en, name_fr, source, user_id, role FROM admin_agency
    JOIN admin_agency_grant ON agency_id = id WHERE id = $1`, [agencyId])).rows).toEqual([{
    id: agencyId, acronym: 'FRC', name_en: 'Fictional River Commission', name_fr: 'Commission fictive du fleuve',
    source: 'connected', user_id: userId, role: 'editor',
  }])
  expect(await other()).toEqual(before)
  await page.goto(target)
  await expect(english).toHaveValue('Fictional River Commission')
  const expected = { acronym: 'FRC', name: { en: 'Fictional River Commission', fr: 'Commission fictive du fleuve' } }
  const update = { ...expected, acronym: 'FRC2', expected }
  await write(page, 'access/agencies/' + agencyId, 'PUT', update)
  await acronym.fill('STALE')
  await button(page, 'Save changes').press('Enter')
  await expect(page.getByText(/The record has changed/)).toBeVisible()
  await expect(acronym).toHaveValue('STALE')
  page.once('dialog', dialog => dialog.accept())
  await page.reload()
  await expect(acronym).toHaveValue('FRC2')
  await link(page, 'Change agency').press('Enter')
  await page.locator('gcds-card[href$="agency=' + reference + '"]').getByRole('link', { name: 'FRC2' }).press('Enter')
  await expect(page.locator('gcds-header [slot="search"] > span')).toHaveText('FRC2')
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(page.locator('gcds-header [slot="search"] > span')).toHaveText(expected.name.en)
  const staff = await browser.newPage()
  try {
    await login(staff, email)
    await staff.goto(target)
    await expect(staff.getByText(/You do not have permission/)).toBeVisible()
    await expect(input(staff, 'agency-en')).toHaveCount(0)
    await write(staff, 'access/agencies/' + agencyId, 'PUT', { ...original, expected: { ...expected, acronym: 'FRC2' } }, 403)
  } finally { await staff.close() }
  expect((await db.query("SELECT target_id FROM admin_access_audit WHERE action = 'agency.rename' AND agency_id = $1", [agencyId])).rows)
    .toEqual([{ target_id: agencyId }, { target_id: agencyId }])
})

test('the Edit link keeps focus when the refreshed agency list reorders', async ({ page }) => {
  await login(page)
  const create = await write(page, 'access/agencies', 'POST', {
    acronym: 'ACF', name: { en: 'Aardvark Community Fund', fr: 'Fonds communautaire Oryctérope' }, source: 'manual',
  }, 201)
  const reference = routeRecordId('agency', id.parse(await create.json()).id)
  await newAgency(page)
  await page.goto(access)
  const rows = page.locator('.access-records li')
  await expect(rows.first()).toContainText(reference)
  await rows.first().getByRole('link', { name: /^Edit/ }).press('Enter')
  await input(page, 'agency-en').fill('Zoological Community Fund')
  await button(page, 'Save changes').press('Enter')
  await expect(rows.last()).toContainText(reference)
  await expect(rows.last().getByRole('link', { name: 'Edit · Zoological Community Fund' })).toBeFocused()
})

test('invalid agency correction links stay unavailable on language change', async ({ page }) => {
  await login(page)
  for (const suffix of ['&agency=1301', '', '&agency=' + routeRecordId('form', '1301'),
    '&agency=' + routeRecordId('agency', '9999999'), '&agency=' + agency + '&agency=' + agency]) {
    const query = '?view=edit-agency' + suffix
    await page.goto(access + query)
    await expect(page.locator('gcds-error-message')).toBeVisible()
    const toggle = link(page, 'Français')
    await expect(toggle).toHaveAttribute('href', '/fr/acces' + query)
    await toggle.press('Enter')
    await expect(page).toHaveURL(origin + '/fr/acces' + query)
    await expect(page.locator('gcds-error-message')).toBeVisible()
    await expect(input(page, 'agency-en')).toHaveCount(0)
    await page.locator('.access-content').getByRole('link', { name: 'Organismes de financement' }).press('Enter')
    await expect(page).toHaveURL(origin + '/fr/acces')
  }
})

test('confirming discard on a same-agency link cancels a proposed removal', async ({ page }) => {
  await login(page)
  const { userId, email } = await staffAccount(page)
  const agencyId = await newAgency(page)
  await write(page, 'access/grants', 'PUT', { agencyId, userId, role: 'editor' })
  const roles = access + '?view=roles&agency=' + routeRecordId('agency', agencyId)
  await page.goto(roles + '&from=workspace')
  await page.locator('#access-role-user').selectOption(userId)
  const role = page.locator('select#access-role')
  await expect(role).toHaveValue('editor')
  await role.selectOption('remove')
  await link(page, 'Agency roles').press('Enter')
  await button(page, 'Discard changes').press('Enter')
  await expect(page).toHaveURL(roles)
  await expect(role).toHaveValue('editor')
  await expect(page.getByRole('list', { name: 'Current agency roles' })).toContainText(email)
  expect((await db.query('SELECT role FROM admin_agency_grant WHERE user_id = $1 AND agency_id = $2', [userId, agencyId])).rows)
    .toEqual([{ role: 'editor' }])
})
